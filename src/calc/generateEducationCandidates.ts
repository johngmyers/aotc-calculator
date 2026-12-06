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

// Generate the candidate points for a regime (either AOTC or LLC).
function generateRegimeCandidates(
    rules: FederalTaxRules,
    stayWithinVitaScope: boolean,
    input: OptimizedEducationInput,
    points: readonly StudentExpenseCost[],
    studentIndex: number,
    regime: EducationCreditCandidate["regime"],
    baseCost: number,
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
}

// Generate the candidate points for the Linear Programming (LP) solver.
export function generateEducationCandidates({
                                                rules,
                                                stayWithinVitaScope,
                                                input,
                                                expenseCosts,
                                            }: GenerateEducationCandidatesParams): EducationCreditCandidate[][] {
    return expenseCosts.map((studentExpenseCosts, studentIndex) => {
        const llcPoints = rules.llc
            ? selectRegimePoints(studentExpenseCosts, "LLC", stayWithinVitaScope)
            : [];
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
                studentExpenseCosts,
                studentIndex,
                "LLC",
                llcBaseCost,
            )
            : [];

        return [...aotcCandidates, ...llcCandidates];
    });
}