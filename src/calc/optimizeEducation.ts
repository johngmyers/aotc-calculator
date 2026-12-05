import type {FederalTaxRules, StudentExpense, TaxError} from "./calculateTaxes.js";
import {AotcInput, calculateAotc} from "./calculateAotc.js";
import {calculateLlc} from "./calculateLlc.js";

export type StudentExpenseCost = StudentExpense & (TaxError | {
    federalCost: number
    stateCost: number
    outOfScopeForVITA: boolean
});

export type BaseAotcExpenseCost = Extract<StudentExpenseCost, { aotcQualifiedExpenses: number }>;
export type StudentExpenseCosts = readonly [StudentExpenseCost, ...StudentExpenseCost[]];

function isTaxError(value: StudentExpenseCost): value is StudentExpenseCost & TaxError {
    return "errorCode" in value;
}

export function areStudentExpenseCostsEqual(
    a: readonly StudentExpenseCost[],
    b: readonly StudentExpenseCost[],
): boolean {
    if (a.length !== b.length) {
        return false;
    }
    return a.every(
        (point, i) => {
            const other = b[i];
            if (point.aotcQualifiedExpenses !== other.aotcQualifiedExpenses) {
                return false;
            }
            if (point.llcQualifiedExpenses !== other.llcQualifiedExpenses) {
                return false;
            }

            if (isTaxError(point) && isTaxError(other)) {
                return (
                    point.errorCode === other.errorCode &&
                    point.errorMessage === other.errorMessage
                );
            }

            if (!isTaxError(point) && !isTaxError(other)) {
                return (
                    point.federalCost === other.federalCost &&
                    point.stateCost === other.stateCost &&
                    point.outOfScopeForVITA === other.outOfScopeForVITA
                );
            }

            return false;
        }
    )
}

export type OptimizeEducationParams = {
    rules: FederalTaxRules
    tiMinusNonrefundable: number
    stayWithinVitaScope: boolean
    input: AotcInput
    expenseCosts: readonly StudentExpenseCosts[]
};

export type OptimizedEducationInput = Omit<AotcInput, "students"> & {
    students: StudentExpense[]
};

function toStudentExpense(expenseCost: StudentExpenseCost): StudentExpense {
    return expenseCost.aotcQualifiedExpenses === undefined
        ? {llcQualifiedExpenses: expenseCost.llcQualifiedExpenses}
        : {aotcQualifiedExpenses: expenseCost.aotcQualifiedExpenses};
}

export function optimizeEducation({
                                      rules,
                                      tiMinusNonrefundable,
                                      stayWithinVitaScope,
                                      input,
                                      expenseCosts,
                                  }: OptimizeEducationParams): OptimizedEducationInput {
    if (tiMinusNonrefundable < 0) {
        tiMinusNonrefundable = 0;
    }

    const workingInput: OptimizedEducationInput = {
        ...input,
        students: expenseCosts.map((costs) => toStudentExpense(costs[0])),
    };

    // todo: Make this work for more than one student. Currently it dumps all cost on earlier students.
    workingInput.students.forEach((initialStudentExpense, i) => {
        let bestStudentExpense: StudentExpense = initialStudentExpense;
        let bestBenefit = Number.NEGATIVE_INFINITY;
        const baseline = expenseCosts[i][0];
        const baseTaxCost = isTaxError(baseline)
            ? 0
            : baseline.federalCost + baseline.stateCost;
        for (const expenseCost of expenseCosts[i]) {
            if (isTaxError(expenseCost)) {
                continue;
            }
            if (stayWithinVitaScope && expenseCost.outOfScopeForVITA) {
                continue;
            }
            const studentExpense = toStudentExpense(expenseCost);
            workingInput.students[i] = studentExpense;

            const aotcResult = calculateAotc(rules, workingInput);
            const llcResult = calculateLlc(rules, workingInput);
            const usableNonrefundableAotc = Math.min(
                tiMinusNonrefundable,
                aotcResult.nonrefundableCredit,
            );
            const usableAotc = aotcResult.refundableCredit + usableNonrefundableAotc;
            const usableLlc = Math.min(
                tiMinusNonrefundable - usableNonrefundableAotc,
                llcResult.nonrefundableCredit,
            );
            const incrementalTaxCost =
                expenseCost.federalCost + expenseCost.stateCost - baseTaxCost;
            const benefit = usableAotc + usableLlc - incrementalTaxCost;
            if (benefit > bestBenefit) {
                bestStudentExpense = studentExpense;
                bestBenefit = benefit;
            }
        }

        workingInput.students[i] = bestStudentExpense;
    });

    return workingInput;
}