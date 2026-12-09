import type {FederalTaxRules, StudentExpense, TaxError} from "./calculateTaxes.js";
import type {AotcInput} from "./calculateAotc.js";
import solver from "javascript-lp-solver";
import type {Model, SolveResult} from "javascript-lp-solver";
import {
    generateEducationCandidates,
    type EducationCreditCandidate,
    type StudentExpenseCost,
    type StudentExpenseCosts,
} from "./generateEducationCandidates.js";

export type {
    BaseAotcExpenseCost,
    StudentExpenseCost,
    StudentExpenseCosts,
} from "./generateEducationCandidates.js";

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

type EducationSolution = {
    candidates: EducationCreditCandidate[]
    objective: number
};

function solveEducationCandidates(
    candidatesByStudent: readonly (readonly EducationCreditCandidate[])[],
    maxLlcExpenses: number | undefined,
    nonrefundableCreditConstraint: { max?: number; min?: number },
    objective: "adjustedBenefit" | "refundableBenefit",
): EducationSolution | undefined {
    const constraints: Model["constraints"] = {};
    const variables: Model["variables"] = {};
    const binaries: NonNullable<Model["binaries"]> = {};

    candidatesByStudent.forEach((candidates, studentIndex) => {
        const studentConstraint = `student_${studentIndex}`;
        constraints[studentConstraint] = {equal: 1};
        candidates.forEach((candidate, candidateIndex) => {
            const variable = `student_${studentIndex}_candidate_${candidateIndex}`;
            variables[variable] = {
                [objective]: candidate[objective],
                [studentConstraint]: 1,
                llcExpenses: candidate.llcExpenses,
                nonrefundableCredit: candidate.nonrefundableCredit,
            };
            binaries[variable] = 1;
        });
    });

    if (maxLlcExpenses !== undefined) {
        constraints.llcExpenses = {max: maxLlcExpenses};
    }
    if (nonrefundableCreditConstraint.max !== undefined || nonrefundableCreditConstraint.min !== undefined) {
        constraints.nonrefundableCredit = nonrefundableCreditConstraint;
    }

    const model: Model = {
        optimize: objective,
        opType: "max",
        constraints,
        variables,
        binaries,
    };
    const solverWithSolve = solver as unknown as { Solve: (model: Model) => SolveResult };
    const result = solverWithSolve.Solve(model);
    if (!result.feasible) {
        return undefined;
    }

    const selectedCandidates = candidatesByStudent.map((candidates, studentIndex) => {
        const selectedIndex = candidates.findIndex((_, candidateIndex) =>
            Number(result[`student_${studentIndex}_candidate_${candidateIndex}`] ?? 0) > 0.5,
        );
        return candidates[selectedIndex];
    });

    return {candidates: selectedCandidates, objective: result.result};
}

export function optimizeEducation({
                                      rules,
                                      tiMinusNonrefundable,
                                      stayWithinVitaScope,
                                      input,
                                      expenseCosts,
                                  }: OptimizeEducationParams): OptimizedEducationInput {
    const maxHeadroom = Math.max(0, tiMinusNonrefundable);
    if (expenseCosts.length === 0) {
        return {...input, students: []};
    }

    const {candidates, maxConstraints} = generateEducationCandidates({
        rules,
        stayWithinVitaScope,
        input,
        expenseCosts,
        maxHeadroom,
    });
    const candidatesWithFallbacks = candidates.map((studentCandidates, studentIndex) => {
        if (studentCandidates.length > 0) {
            return studentCandidates;
        }

        const firstExpense = expenseCosts[studentIndex][0];
        return [{
            studentIndex,
            regime: firstExpense.llcQualifiedExpenses === undefined ? "AOTC" : "LLC",
            studentExpense: toStudentExpense(firstExpense),
            llcExpenses: 0,
            nonrefundableCredit: 0,
            adjustedBenefit: 0,
            refundableBenefit: 0,
            cost: 0,
        } satisfies EducationCreditCandidate];
    });

    // First, generate a solution with nonrefundable credits capped to the available headroom.
    const cappedSolution = solveEducationCandidates(
        candidatesWithFallbacks,
        maxConstraints.llcExpenses,
        {max: maxConstraints.nonrefundableCredit},
        "adjustedBenefit",
    );
    // Next, unless refund-ineligible, generate a solution requiring enough nonrefundable
    // credits to fill all available headroom, but considering only the benefit of refundable credits.
    const refundableSolution = input.refundableIneligible
        ? undefined
        : solveEducationCandidates(
            candidatesWithFallbacks,
            maxConstraints.llcExpenses,
            {min: maxHeadroom},
            "refundableBenefit",
        );

    const cappedBenefit = cappedSolution?.objective ?? Number.NEGATIVE_INFINITY;
    const refundableBenefit = refundableSolution
        ? maxHeadroom + refundableSolution.objective
        : Number.NEGATIVE_INFINITY;
    // Choose whichever solution gives the better benefit.
    const selectedSolution = refundableBenefit > cappedBenefit
        ? refundableSolution!
        : cappedSolution;

    return {
        ...input,
        students: selectedSolution?.candidates.map(({studentExpense}) => studentExpense)
            ?? expenseCosts.map((costs) => toStudentExpense(costs[0])),
    };
}