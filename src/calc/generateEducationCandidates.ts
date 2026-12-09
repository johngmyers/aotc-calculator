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

// If stayWithinVitaScope, trim the out-of-scope points within a regime beyond the first such out-of-scope point.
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

function withLlcExpenses(
    candidate: EducationCreditCandidate,
    llcExpenses: number,
    rules: LlcRules,
    agi: number,
): EducationCreditCandidate {
    const nonrefundableCredit = calculateLlcCredit(llcExpenses, rules, agi);
    return {
        ...candidate,
        llcExpenses,
        nonrefundableCredit,
        adjustedBenefit: nonrefundableCredit - candidate.cost,
    };
}

// Prune LLC candidates with LLC expenses above the given limit.
function capAboveLimitLlcCandidates(
    candidatesByStudent: readonly (readonly EducationCreditCandidate[])[],
    llcExpensesLimit: number,
    rules: LlcRules,
    agi: number,
): EducationCreditCandidate[][] {
    return candidatesByStudent.map((candidates) => {
        const llcCandidates = candidates.filter(({regime}) => regime === "LLC");
        const [baseCandidate] = llcCandidates;
        if (!baseCandidate) {
            return [...candidates];
        }

        const baseQualifiedExpenses = baseCandidate.studentExpense.llcQualifiedExpenses ?? baseCandidate.llcExpenses;
        const limitedLlcCandidates = baseQualifiedExpenses > llcExpensesLimit
            ? [withLlcExpenses(baseCandidate, llcExpensesLimit, rules, agi)]
            : llcCandidates.filter(({studentExpense, llcExpenses}) =>
                (studentExpense.llcQualifiedExpenses ?? llcExpenses) <= llcExpensesLimit,
            );

        return [
            ...candidates.filter(({regime}) => regime !== "LLC"),
            ...limitedLlcCandidates,
        ];
    });
}

// Generate "synthetic" LLC candidates.
// When the sum of all the "base" (lowest) LLC candidates per student is above the constraint on LLC
// expense benefit (either statutory or derived from the nonrefundable credit headroom), create
// additional candidates with fewer expenses but the same cost. That permits the LP solver to
// accurately model forgoing excess LLC expenses.
function generateLlcSyntheticCandidates(
    candidatesByStudent: readonly (readonly EducationCreditCandidate[])[],
    llcExpensesConstraint: number,
    rules: LlcRules,
    agi: number,
): EducationCreditCandidate[][] {
    const baseCandidates = candidatesByStudent.map((candidates) =>
        candidates.find(({regime}) => regime === "LLC"),
    );
    const baseExpenses = baseCandidates.map((candidate) => candidate?.llcExpenses ?? 0);
    if (baseExpenses.reduce((total, expenses) => total + expenses, 0) <= llcExpensesConstraint) {
        return candidatesByStudent.map(() => []);
    }

    return candidatesByStudent.map((_, studentIndex) => {
        const baseCandidate = baseCandidates[studentIndex];
        if (!baseCandidate) {
            return [];
        }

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
            const expense = Math.min(
                baseCandidate.llcExpenses,
                Math.max(0, llcExpensesConstraint - otherExpenseSum),
            );
            if (expense < baseCandidate.llcExpenses) {
                reducedExpenses.add(expense);
            }
        });

        return [...reducedExpenses].map((llcExpenses) =>
            withLlcExpenses(baseCandidate, llcExpenses, rules, agi),
        );
    });
}

function generateNonrefundableCreditSyntheticCandidate(
    candidate: EducationCreditCandidate,
    nonrefundableCredit: number,
): EducationCreditCandidate {
    return {
        ...candidate,
        nonrefundableCredit,
        adjustedBenefit: nonrefundableCredit + candidate.refundableBenefit,
    };
}

// Generate "synthetic" points to deal with the maximum headroom for use of nonrefundable credits.
// When necessary to model forgoing nonrefundable credits due to insufficient headroom, create
// additional candidates with fewer nonrefundable credits, the same refundable credits, but the
// same cost.
function generateNonrefundableCreditSyntheticPoints(
    candidatesByStudent: readonly (readonly EducationCreditCandidate[])[],
    nonrefundableCreditConstraint: number,
): EducationCreditCandidate[][] {
    return candidatesByStudent.map((candidates, studentIndex) => {
        const otherCredits = candidatesByStudent.flatMap((otherCandidates, otherStudentIndex) => {
            if (otherStudentIndex === studentIndex) {
                return [];
            }
            return (["AOTC", "LLC"] as const).flatMap((regime) => {
                const regimeCredits = otherCandidates
                    .filter((candidate) => candidate.regime === regime)
                    .map(({nonrefundableCredit}) => nonrefundableCredit)
                    .filter((credit) => credit > 0);
                return [...new Set(regimeCredits)];
            });
        });
        const otherCreditSums = new Set([0]);
        otherCredits.forEach((credit) => {
            [...otherCreditSums].forEach((sum) => {
                otherCreditSums.add(Math.min(nonrefundableCreditConstraint, sum + credit));
            });
        });

        return candidates.flatMap((candidate) => [...otherCreditSums]
            .map((otherCredit) => Math.max(0, nonrefundableCreditConstraint - otherCredit))
            .filter((credit) => credit < candidate.nonrefundableCredit)
            .map((credit) => generateNonrefundableCreditSyntheticCandidate(candidate, credit)),
        );
    });
}

// Generate the candidate points for a regime (either AOTC or LLC).
function generateRegimeCandidates(
    rules: FederalTaxRules,
    stayWithinVitaScope: boolean,
    input: OptimizedEducationInput,
    points: readonly StudentExpenseCost[],
    studentIndex: number,
    regime: EducationCreditCandidate["regime"],
    baseCost: number,
    llcOpportunityCost = 0,
): EducationCreditCandidate[] {
    const selectedPoints = selectRegimePoints(points, regime, stayWithinVitaScope);
    return selectedPoints.map((point): EducationCreditCandidate => {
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
                adjustedBenefit: aotcCredit - cost + llcOpportunityCost,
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
            llcExpenses: Math.min(Math.max(0, rawExpenses), rules.llc!.qualifiedExpenseCap),
            nonrefundableCredit: llcCredit,
            adjustedBenefit: llcCredit - cost,
            refundableBenefit: cost === 0 ? 0 : -cost,
            cost,
        };
    });
}

// Generate the candidate points for the Linear Programming (LP) solver.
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
    const generateCandidates = (
        llcPointsByStudent: readonly (readonly CalculatedStudentExpenseCost[])[],
    ): EducationCreditCandidate[][] => expenseCosts.map((studentExpenseCosts, studentIndex) => {
        const llcPoints = llcPointsByStudent[studentIndex];
        const baselineLlc = llcPoints[0];
        const baseline = baselineLlc ?? studentExpenseCosts.find(isCalculatedStudentExpenseCost);
        const llcBaseCost = (baseline ? baseline.federalCost + baseline.stateCost : 0) + 1;
        const baseLlcBenefit = baselineLlc
            ? calculateLlcCredit(baselineLlc.llcQualifiedExpenses!, rules.llc!, input.agi)
            : 0;
        const llcOpportunityCost = -baseLlcBenefit;
        const aotcCandidates = rules.aotc
            ? generateRegimeCandidates(
                rules,
                stayWithinVitaScope,
                input,
                studentExpenseCosts,
                studentIndex,
                "AOTC",
                llcBaseCost,
                llcOpportunityCost,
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
            )
            : [];

        return [...aotcCandidates, ...llcCandidates];
    });

    const generatedCandidates = generateCandidates(selectedLlcPoints);
    const baseCandidates = rules.llc
        ? capAboveLimitLlcCandidates(
            generatedCandidates,
            rules.llc.qualifiedExpenseCap,
            rules.llc,
            input.agi,
        )
        : generatedCandidates;
    const initialMaxConstraints = calculateMaxConstraints(rules, input, baseCandidates, maxHeadroom);
    const candidatesWithLlcLimit = rules.llc && initialMaxConstraints.llcExpenses !== undefined
        ? capAboveLimitLlcCandidates(baseCandidates, initialMaxConstraints.llcExpenses, rules.llc, input.agi)
        : baseCandidates;
    const llcSyntheticCandidates = rules.llc && initialMaxConstraints.llcExpenses !== undefined
        ? generateLlcSyntheticCandidates(
            candidatesWithLlcLimit,
            initialMaxConstraints.llcExpenses,
            rules.llc,
            input.agi,
        )
        : expenseCosts.map(() => []);
    const candidatesWithoutNonrefundableCreditSyntheticPoints = candidatesWithLlcLimit.map((studentCandidates, studentIndex) => [
        ...studentCandidates,
        ...llcSyntheticCandidates[studentIndex],
    ]);
    const maxConstraints = calculateMaxConstraints(
        rules,
        input,
        candidatesWithoutNonrefundableCreditSyntheticPoints,
        maxHeadroom,
    );
    const nonrefundableCreditSyntheticPoints = maxConstraints.nonrefundableCredit !== undefined
        ? generateNonrefundableCreditSyntheticPoints(
            candidatesWithoutNonrefundableCreditSyntheticPoints,
            maxConstraints.nonrefundableCredit,
        )
        : expenseCosts.map(() => []);
    const candidates = candidatesWithoutNonrefundableCreditSyntheticPoints.map((studentCandidates, studentIndex) => [
        ...studentCandidates,
        ...nonrefundableCreditSyntheticPoints[studentIndex],
    ]);

    return {candidates, maxConstraints};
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
