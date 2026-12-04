import {TaxError} from "./calculateTaxes.js";
import {AotcInput, calculateAotc} from "./calculateAotc.js";
import type {FederalTaxRules} from "./calculateTaxes.js";

export type StudentExpenseCost = { aotcQualifiedExpenses: number } & (TaxError | {
    federalCost: number
    stateCost: number
    outOfScopeForVITA: boolean
});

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
    expenseCosts: readonly (readonly StudentExpenseCost[])[]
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
                    aotcQualifiedExpenses: expenseCosts[i][0].aotcQualifiedExpenses,
                }
            }
        )
    }

    // todo: Make this work for more than one student. Currently it dumps all cost on earlier students.
    workingAotcInput.students.forEach((_, i) => {
        let bestQualifiedExpenses = expenseCosts[i][0].aotcQualifiedExpenses;
        let bestBenefit = -1;
        for (const expenseCost of expenseCosts[i]) {
            if ("errorCode" in expenseCost) {
                continue;
            }
            if (stayWithinVitaScope && expenseCost.outOfScopeForVITA) {
                continue;
            }
            workingAotcInput.students[i] = {
                aotcQualifiedExpenses: expenseCost.aotcQualifiedExpenses,
            };

            const aotcResult = calculateAotc(rules, workingAotcInput);
            const credit = aotcResult.refundableCredit + Math.min(tiMinusNonrefundable, aotcResult.nonrefundableCredit);
            const benefit = credit - expenseCost.federalCost - expenseCost.stateCost;
            if (benefit > bestBenefit) {
                bestQualifiedExpenses = expenseCost.aotcQualifiedExpenses
                bestBenefit = benefit;
            }
        }

        workingAotcInput.students[i] = {
            aotcQualifiedExpenses: bestQualifiedExpenses,
        };
    })

    return workingAotcInput;
}