import type {FederalTaxRules, StudentExpense, TaxError} from "./calculateTaxes.js";
import type {AotcRules} from "./calculateAotc.js";
import type {LlcRules} from "./calculateLlc.js";
import type {OptimizedEducationInput} from "./optimizeEducation.js";
import {round} from "./round.js";

export type StudentExpenseCost = StudentExpense & (TaxError | {
    federalCost: number
    stateCost: number
    outOfScopeForVITA: boolean
});

export type BaseAotcExpenseCost = Extract<StudentExpenseCost, { aotcQualifiedExpenses: number }>;
export type StudentExpenseCosts = readonly [StudentExpenseCost, ...StudentExpenseCost[]];

export type EducationCreditCandidate = {
    studentIndex: number
    regime: "AOTC" | "LLC"
    studentExpense: StudentExpense
    llcExpenses: number
    nonrefundableCredit: number
    adjustedBenefit: number
    refundableBenefit: number
    cost: number
};

export type GenerateEducationCandidatesParams = {
    rules: FederalTaxRules
    stayWithinVitaScope: boolean
    input: OptimizedEducationInput
    expenseCosts: readonly (readonly StudentExpenseCost[])[]
    maxHeadroom: number
};

export type EducationCreditMaxConstraints = {
    llcExpenses?: number
    nonrefundableCredit?: number
};

export type GenerateEducationCandidatesResult = {
    candidates: EducationCreditCandidate[][]
    maxConstraints: EducationCreditMaxConstraints
};

type CalculatedStudentExpenseCost = StudentExpense & {
    federalCost: number
    stateCost: number
    outOfScopeForVITA: boolean
};

function isCalculatedStudentExpenseCost(
    value: StudentExpenseCost,
): value is CalculatedStudentExpenseCost {
    return !("errorCode" in value);
}

function getPhaseoutFactor(agi: number, phaseoutStart: number, phaseoutRange: number): number {
    if (agi <= phaseoutStart) {
        return 1;
    }
    if (phaseoutRange <= 0) {
        return 0;
    }
    const rangeLeft = Math.max(0, phaseoutRange - (agi - phaseoutStart));
    return round((rangeLeft * 1000) / phaseoutRange) / 1000;
}

function calculateAotcCredit(
    qualifiedExpenses: number,
    rules: AotcRules,
    agi: number,
): number {
    const expenses = Math.max(0, qualifiedExpenses);
    let adjustedExpenses = Math.min(expenses, rules.firstTierCap);
    if (expenses > rules.firstTierCap) {
        const secondTierExpenses = Math.min(expenses, rules.secondTierCap) - rules.firstTierCap;
        adjustedExpenses += secondTierExpenses * rules.secondTierRate;
    }
    return adjustedExpenses * getPhaseoutFactor(agi, rules.phaseoutStart, rules.phaseoutRange);
}

function calculateLlcCredit(
    qualifiedExpenses: number,
    rules: LlcRules,
    agi: number,
): number {
    return Math.min(Math.max(0, qualifiedExpenses), rules.qualifiedExpenseCap) *
        rules.creditRate *
        getPhaseoutFactor(agi, rules.phaseoutStart, rules.phaseoutRange);
}

function selectRegimePoints(
    points: readonly StudentExpenseCost[],
    regime: EducationCreditCandidate["regime"],
    stayWithinVitaScope: boolean,
): CalculatedStudentExpenseCost[] {
    const regimePoints = points.filter((point): point is CalculatedStudentExpenseCost =>
        isCalculatedStudentExpenseCost(point) && (regime === "AOTC"
            ? point.aotcQualifiedExpenses !== undefined
            : point.llcQualifiedExpenses !== undefined),
    );
    if (!stayWithinVitaScope) {
        return regimePoints;
    }

    const inScopePoints = regimePoints.filter((point) => !point.outOfScopeForVITA);
    return inScopePoints.length > 0 ? inScopePoints : regimePoints.slice(0, 1);
}

function capAboveLimitLlcPoints(
    basePointsByStudent: readonly (readonly CalculatedStudentExpenseCost[])[],
    qualifiedExpenseCap: number,
): CalculatedStudentExpenseCost[][] {
    return basePointsByStudent.map((points) => {
        const [basePoint] = points;
        if (basePoint && basePoint.llcQualifiedExpenses! > qualifiedExpenseCap) {
            return [{
                llcQualifiedExpenses: qualifiedExpenseCap,
                federalCost: basePoint.federalCost,
                stateCost: basePoint.stateCost,
                outOfScopeForVITA: basePoint.outOfScopeForVITA,
            }];
        }

        return points.filter((point) => point.llcQualifiedExpenses! <= qualifiedExpenseCap);
    });
}

function generateLlcSyntheticPoints(
    basePointsByStudent: readonly (readonly CalculatedStudentExpenseCost[])[],
    llcExpensesConstraint: number,
): CalculatedStudentExpenseCost[][] {
    const baseExpenses = basePointsByStudent.map(([basePoint]) =>
        Math.max(0, basePoint?.llcQualifiedExpenses ?? 0),
    );
    if (baseExpenses.reduce((total, expenses) => total + expenses, 0) <= llcExpensesConstraint) {
        return basePointsByStudent.map(() => []);
    }

    return basePointsByStudent.map(([basePoint], studentIndex) => {
        if (!basePoint) {
            return [];
        }

        const baseExpense = baseExpenses[studentIndex];
        const otherStudentsExpenseSums = new Set([0]);
        baseExpenses.forEach((otherExpense, otherStudentIndex) => {
            if (otherStudentIndex === studentIndex) {
                return;
            }
            [...otherStudentsExpenseSums].forEach((sum) => {
                otherStudentsExpenseSums.add(Math.min(llcExpensesConstraint, sum + otherExpense));
            });
        });

        const reducedExpenses = new Set<number>();
        otherStudentsExpenseSums.forEach((otherExpenseSum) => {
            const expense = Math.min(baseExpense, Math.max(0, llcExpensesConstraint - otherExpenseSum));
            if (expense < baseExpense) {
                reducedExpenses.add(expense);
            }
        });

        return [...reducedExpenses].map((llcQualifiedExpenses): CalculatedStudentExpenseCost => ({
            llcQualifiedExpenses,
            federalCost: basePoint.federalCost,
            stateCost: basePoint.stateCost,
            outOfScopeForVITA: basePoint.outOfScopeForVITA,
        }));
    });
}

function generateRegimeCandidates(
    rules: FederalTaxRules,
    stayWithinVitaScope: boolean,
    input: OptimizedEducationInput,
    points: readonly StudentExpenseCost[],
    studentIndex: number,
    regime: EducationCreditCandidate["regime"],
    baseCost: number,
    additionalPoints: readonly CalculatedStudentExpenseCost[] = [],
): EducationCreditCandidate[] {
    const selectedPoints = selectRegimePoints(points, regime, stayWithinVitaScope);
    const regimePoints = regime === "LLC" ? [...selectedPoints, ...additionalPoints] : selectedPoints;
    const candidates = regimePoints.map((point): EducationCreditCandidate => {
        const cost = point.federalCost + point.stateCost - baseCost;
        if (regime === "AOTC") {
            const rawExpenses = point.aotcQualifiedExpenses!;
            const aotcCredit = calculateAotcCredit(rawExpenses, rules.aotc!, input.agi);
            const refundableCredit = input.refundableIneligible
                ? 0
                : aotcCredit * rules.aotc!.refundableRate;
            return {
                studentIndex,
                regime,
                studentExpense: {aotcQualifiedExpenses: rawExpenses},
                llcExpenses: 0,
                nonrefundableCredit: aotcCredit - refundableCredit,
                adjustedBenefit: aotcCredit - cost,
                refundableBenefit: refundableCredit - cost,
                cost,
            };
        }

        const rawExpenses = point.llcQualifiedExpenses!;
        const llcCredit = calculateLlcCredit(rawExpenses, rules.llc!, input.agi);
        return {
            studentIndex,
            regime,
            studentExpense: {llcQualifiedExpenses: rawExpenses},
            llcExpenses: Math.max(0, rawExpenses),
            nonrefundableCredit: llcCredit,
            adjustedBenefit: llcCredit - cost,
            refundableBenefit: cost === 0 ? 0 : -cost,
            cost,
        };
    });

    return candidates;
}

export function generateEducationCandidates({
                                                rules,
                                                stayWithinVitaScope,
                                                input,
                                                expenseCosts,
                                                maxHeadroom,
                                            }: GenerateEducationCandidatesParams): GenerateEducationCandidatesResult {
    const selectedLlcPoints = rules.llc
        ? expenseCosts.map((studentExpenseCosts) =>
            selectRegimePoints(studentExpenseCosts, "LLC", stayWithinVitaScope),
        )
        : expenseCosts.map(() => []);
    const statutoryCappedLlcPoints = rules.llc
        ? capAboveLimitLlcPoints(selectedLlcPoints, rules.llc.qualifiedExpenseCap)
        : selectedLlcPoints;

    const generateCandidates = (
        llcPointsByStudent: readonly (readonly CalculatedStudentExpenseCost[])[],
        llcSyntheticPointsByStudent: readonly (readonly CalculatedStudentExpenseCost[])[],
    ): EducationCreditCandidate[][] => expenseCosts.map((studentExpenseCosts, studentIndex) => {
        const llcPoints = llcPointsByStudent[studentIndex];
        const baselineLlc = llcPoints[0];
        const baseline = baselineLlc ?? studentExpenseCosts.find(isCalculatedStudentExpenseCost);
        const llcBaseCost = (baseline ? baseline.federalCost + baseline.stateCost : 0) + 1;
        const baseLlcBenefit = baselineLlc
            ? calculateLlcCredit(baselineLlc.llcQualifiedExpenses!, rules.llc!, input.agi)
            : 0;
        const aotcBaseCost = llcBaseCost - baseLlcBenefit;
        const aotcCandidates = rules.aotc
            ? generateRegimeCandidates(
                rules,
                stayWithinVitaScope,
                input,
                studentExpenseCosts,
                studentIndex,
                "AOTC",
                aotcBaseCost,
            )
            : [];
        const llcCandidates = rules.llc
            ? generateRegimeCandidates(
                rules,
                stayWithinVitaScope,
                input,
                llcPoints,
                studentIndex,
                "LLC",
                llcBaseCost,
                llcSyntheticPointsByStudent[studentIndex],
            )
            : [];

        return [...aotcCandidates, ...llcCandidates];
    });

    const baseCandidates = generateCandidates(statutoryCappedLlcPoints, expenseCosts.map(() => []));
    const initialMaxConstraints = calculateMaxConstraints(rules, input, baseCandidates, maxHeadroom);
    const cappedLlcPoints = rules.llc && initialMaxConstraints.llcExpenses !== undefined
        ? capAboveLimitLlcPoints(statutoryCappedLlcPoints, initialMaxConstraints.llcExpenses)
        : statutoryCappedLlcPoints;
    const llcSyntheticPointsByStudent = rules.llc && initialMaxConstraints.llcExpenses !== undefined
        ? generateLlcSyntheticPoints(cappedLlcPoints, initialMaxConstraints.llcExpenses)
        : expenseCosts.map(() => []);
    const candidates = generateCandidates(cappedLlcPoints, llcSyntheticPointsByStudent);

    return {
        candidates,
        maxConstraints: calculateMaxConstraints(rules, input, candidates, maxHeadroom),
    };
}

function calculateMaxConstraints(
    rules: FederalTaxRules,
    input: OptimizedEducationInput,
    candidates: readonly (readonly EducationCreditCandidate[])[],
    maxHeadroom: number,
): EducationCreditMaxConstraints {
    const availableHeadroom = Math.max(0, maxHeadroom);
    const maxConstraints: EducationCreditMaxConstraints = {};

    if (rules.llc) {
        const phasedOutCreditRate = rules.llc.creditRate * getPhaseoutFactor(
            input.agi,
            rules.llc.phaseoutStart,
            rules.llc.phaseoutRange,
        );
        const expensesSufficientForHeadroom = availableHeadroom === 0
            ? 0
            : phasedOutCreditRate > 0
                ? availableHeadroom / phasedOutCreditRate
                : Number.POSITIVE_INFINITY;
        const maxLlcExpenses = Math.min(
            rules.llc.qualifiedExpenseCap,
            expensesSufficientForHeadroom,
        );
        const totalMaxLlcExpenses = candidates.reduce((total, studentCandidates) =>
            total + studentCandidates.reduce((max, candidate) => Math.max(max, candidate.llcExpenses), 0), 0);

        if (totalMaxLlcExpenses > maxLlcExpenses) {
            maxConstraints.llcExpenses = maxLlcExpenses;
        }
    }

    const totalMaxNonrefundableCredit = candidates.reduce((total, studentCandidates) =>
        total + studentCandidates.reduce((max, candidate) => Math.max(max, candidate.nonrefundableCredit), 0), 0);
    if (totalMaxNonrefundableCredit >= availableHeadroom) {
        maxConstraints.nonrefundableCredit = availableHeadroom;
    }

    return maxConstraints;
}
