import type {FederalTaxRules} from "./calculateTaxes.js";
import {TaxError} from "./calculateTaxes.js";
import {AotcInput, calculateAotc} from "./calculateAotc.js";

export type StudentExpenseCost = (
    | { aotcQualifiedExpenses: number; llcQualifiedExpenses?: never }
    | { aotcQualifiedExpenses?: never; llcQualifiedExpenses: number }
    ) & (TaxError | {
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

export type OptimizeAotcParams = {
    rules: FederalTaxRules
    tiMinusNonrefundable: number
    stayWithinVitaScope: boolean
    input: AotcInput
    expenseCosts: readonly StudentExpenseCosts[]
};

export function optimizeAotc({
                                 rules,
                                 tiMinusNonrefundable,
                                 stayWithinVitaScope,
                                 input,
                                 expenseCosts,
                             }: OptimizeAotcParams): AotcInput {
    if (tiMinusNonrefundable < 0) {
        tiMinusNonrefundable = 0;
    }

    let workingAotcInput = {
        ...input,
        students: Array.from(
            {length: expenseCosts.length},
            (_, i) => {
                return {
                    aotcQualifiedExpenses: expenseCosts[i][0].aotcQualifiedExpenses ?? 0,
                }
            }
        )
    }

    // todo: Make this work for more than one student. Currently it dumps all cost on earlier students.
    workingAotcInput.students.forEach((_, i) => {
        const initialExpenseCost = expenseCosts[i][0];
        let bestQualifiedExpenses = initialExpenseCost.aotcQualifiedExpenses ?? 0;
        if (initialExpenseCost.aotcQualifiedExpenses === undefined) {
            workingAotcInput.students[i] = {aotcQualifiedExpenses: bestQualifiedExpenses};
            return;
        }
        let bestBenefit = -1;
        for (const expenseCost of expenseCosts[i]) {
            if ("errorCode" in expenseCost) {
                continue;
            }
            const qualifiedExpenses = expenseCost.aotcQualifiedExpenses;
            if (qualifiedExpenses === undefined) {
                continue;
            }
            if (stayWithinVitaScope && expenseCost.outOfScopeForVITA) {
                continue;
            }
            workingAotcInput.students[i] = {
                aotcQualifiedExpenses: qualifiedExpenses,
            };

            const aotcResult = calculateAotc(rules, workingAotcInput);
            const credit = aotcResult.refundableCredit + Math.min(tiMinusNonrefundable, aotcResult.nonrefundableCredit);
            const benefit = credit - expenseCost.federalCost - expenseCost.stateCost;
            if (benefit > bestBenefit) {
                bestQualifiedExpenses = qualifiedExpenses
                bestBenefit = benefit;
            }
        }

        workingAotcInput.students[i] = {
            aotcQualifiedExpenses: bestQualifiedExpenses,
        };
    })

    return workingAotcInput;
}