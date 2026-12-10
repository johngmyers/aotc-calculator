import type {FederalTaxRules, StudentExpense, TaxError} from "./calculateTaxes.js";
import {type AotcInput, calculateAotc} from "./calculateAotc.js";
import {calculateLlc} from "./calculateLlc.js";
import type {Model, SolveResult} from "javascript-lp-solver";
import solver from "javascript-lp-solver";
import {
    type EducationCreditCandidate,
    generateEducationCandidates,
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
};

function solveEducationCandidates(
    candidatesByStudent: readonly (readonly EducationCreditCandidate[])[],
    maxLlcExpenses: number | undefined,
    maxLlcStudents: number,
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
                llcStudents: candidate.regime === "LLC" ? 1 : 0,
                nonrefundableCredit: candidate.nonrefundableCredit,
            };
            binaries[variable] = 1;
        });
    });

    if (maxLlcExpenses !== undefined) {
        constraints.llcExpenses = {max: maxLlcExpenses};
    }
    constraints.llcStudents = {max: maxLlcStudents};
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

    return {candidates: selectedCandidates};
}

function calculateExactNetBenefit(
    solution: EducationSolution,
    rules: FederalTaxRules,
    input: AotcInput,
    expenseCosts: readonly StudentExpenseCosts[],
    maxHeadroom: number,
): number {
    const optimizedInput: AotcInput = {
        ...input,
        students: solution.candidates.map(({studentExpense}) => studentExpense),
    };
    const aotcResult = calculateAotc(rules, optimizedInput);
    const llcResult = calculateLlc(rules, optimizedInput);
    const usableCredits = aotcResult.refundableCredit + Math.min(
        maxHeadroom,
        aotcResult.nonrefundableCredit + llcResult.nonrefundableCredit,
    );
    const incrementalTaxCost = solution.candidates.reduce((total, candidate, studentIndex) => {
        const studentCosts = expenseCosts[studentIndex];
        const [base] = studentCosts;
        const baseCost = isTaxError(base) ? 0 : base.federalCost + base.stateCost;
        const selected = studentCosts.find((expenseCost) => {
            if (isTaxError(expenseCost)) {
                return false;
            }
            return candidate.studentExpense.aotcQualifiedExpenses !== undefined
                ? expenseCost.aotcQualifiedExpenses === candidate.studentExpense.aotcQualifiedExpenses
                : expenseCost.llcQualifiedExpenses === candidate.studentExpense.llcQualifiedExpenses;
        });
        const selectedCost = selected && !isTaxError(selected)
            ? selected.federalCost + selected.stateCost
            : 0;
        return total + selectedCost - baseCost;
    }, 0);

    return usableCredits - incrementalTaxCost;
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

    const minLlcStudents = candidatesWithFallbacks.filter((studentCandidates) =>
        studentCandidates.every(({regime}) => regime === "LLC"),
    ).length;
    const maxLlcStudents = candidatesWithFallbacks.filter((studentCandidates) =>
        studentCandidates.some(({regime}) => regime === "LLC"),
    ).length;
    let selectedSolution: EducationSolution | undefined;
    let selectedBenefit = Number.NEGATIVE_INFINITY;

    const considerSolution = (solution: EducationSolution | undefined) => {
        if (!solution) {
            return;
        }
        const exactBenefit = calculateExactNetBenefit(
            solution,
            rules,
            input,
            expenseCosts,
            maxHeadroom,
        );
        if (exactBenefit > selectedBenefit) {
            selectedBenefit = exactBenefit;
            selectedSolution = solution;
        }
    };

    // Unless refund-ineligible, generate a solution requiring enough nonrefundable
    // credits to fill all available headroom, but considering only the benefit of refundable credits.
    if (!input.refundableIneligible) {
        considerSolution(solveEducationCandidates(
            candidatesWithFallbacks,
            maxConstraints.llcExpenses,
            maxLlcStudents,
            {min: maxHeadroom},
            "refundableBenefit",
        ));
    }

    let llcStudentLimit = maxLlcStudents;
    while (llcStudentLimit >= minLlcStudents) {
        // Consider a solution with nonrefundable credits capped to the available headroom.
        // Then to account for the cap reducing the opportunity cost of giving up LLC for
        // an additional student, keep considering solutions with successively lower caps
        // on the number of LLC students.
        const cappedSolution = solveEducationCandidates(
            candidatesWithFallbacks,
            maxConstraints.llcExpenses,
            llcStudentLimit,
            {max: maxConstraints.nonrefundableCredit},
            "adjustedBenefit",
        );
        considerSolution(cappedSolution);

        if (!cappedSolution) {
            break;
        }
        const selectedLlcStudents = cappedSolution.candidates.filter(({regime}) => regime === "LLC").length;
        if (selectedLlcStudents <= minLlcStudents) {
            break;
        }
        llcStudentLimit = selectedLlcStudents - 1;
    }

    return {
        ...input,
        students: selectedSolution?.candidates.map(({studentExpense}) => studentExpense)
            ?? expenseCosts.map((costs) => toStudentExpense(costs[0])),
    };
}