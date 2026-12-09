import {describe, expect, it} from "vitest";
import {FederalRules} from "../../src/rules/federal.js";
import {
    generateEducationCandidates,
    type EducationCreditCandidate,
} from "../../src/calc/generateEducationCandidates.js";
import type {StudentExpenseCost} from "../../src/calc/optimizeEducation.js";

const rules2026 = FederalRules[2026].mfj!;

function generate(
    expenseCosts: readonly (readonly StudentExpenseCost[])[],
    overrides: Partial<Parameters<typeof generateEducationCandidates>[0]> = {},
): EducationCreditCandidate[][] {
    return generateResult(expenseCosts, overrides).candidates;
}

function generateResult(
    expenseCosts: readonly (readonly StudentExpenseCost[])[],
    overrides: Partial<Parameters<typeof generateEducationCandidates>[0]> = {},
) {
    return generateEducationCandidates({
        rules: rules2026,
        input: {agi: 80_000, students: []},
        stayWithinVitaScope: false,
        maxHeadroom: 10_000,
        expenseCosts,
        ...overrides,
    });
}

function getQualifiedExpenses(candidate: EducationCreditCandidate): number {
    return candidate.studentExpense.aotcQualifiedExpenses ?? candidate.studentExpense.llcQualifiedExpenses!;
}

describe("generateEducationCandidates", () => {
    it("calculates AOTC benefits and tax costs", () => {
        const candidates = generate([[
            {aotcQualifiedExpenses: 0, federalCost: 100, stateCost: 20, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 2000, federalCost: 120, stateCost: 25, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 4000, federalCost: 140, stateCost: 30, outOfScopeForVITA: false},
        ]], {input: {agi: 165_000, students: []}})[0];

        expect(candidates).toEqual([
            expect.objectContaining({
                regime: "AOTC",
                studentIndex: 0,
                studentExpense: {aotcQualifiedExpenses: 0},
                llcExpenses: 0,
                nonrefundableCredit: 0,
                adjustedBenefit: 1,
                refundableBenefit: 1,
                cost: -1,
            }),
            expect.objectContaining({
                regime: "AOTC",
                studentIndex: 0,
                studentExpense: {aotcQualifiedExpenses: 2000},
                nonrefundableCredit: 900,
                adjustedBenefit: 1476,
                refundableBenefit: 576,
                cost: 24,
            }),
            expect.objectContaining({
                regime: "AOTC",
                studentIndex: 0,
                studentExpense: {aotcQualifiedExpenses: 4000},
                nonrefundableCredit: 1125,
                adjustedBenefit: 1826,
                refundableBenefit: 701,
                cost: 49,
            }),
        ]);
    });

    it("generates LLC candidates with AGI-phased benefits and a baseline incentive", () => {
        const candidates = generate([[
            {llcQualifiedExpenses: 1000, federalCost: 100, stateCost: 20, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 3000, federalCost: 130, stateCost: 25, outOfScopeForVITA: false},
        ]], {input: {agi: 165_000, students: []}})[0];

        expect(candidates).toEqual([
            expect.objectContaining({
                regime: "LLC",
                studentIndex: 0,
                studentExpense: {llcQualifiedExpenses: 1000},
                llcExpenses: 1000,
                adjustedBenefit: 151,
                refundableBenefit: 1,
                cost: -1,
            }),
            expect.objectContaining({
                regime: "LLC",
                studentIndex: 0,
                studentExpense: {llcQualifiedExpenses: 3000},
                llcExpenses: 3000,
                adjustedBenefit: 416,
                refundableBenefit: -34,
                cost: 34,
            }),
        ]);
    });

    it("prefers in-scope points per regime and keeps one fallback if a regime has none", () => {
        const candidates = generate([[
            {aotcQualifiedExpenses: 0, federalCost: 100, stateCost: 20, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 2000, federalCost: 120, stateCost: 20, outOfScopeForVITA: true},
            {llcQualifiedExpenses: 1000, federalCost: 110, stateCost: 20, outOfScopeForVITA: true},
            {llcQualifiedExpenses: 2000, federalCost: 120, stateCost: 20, outOfScopeForVITA: true},
        ]], {stayWithinVitaScope: true})[0];

        expect(candidates.map((candidate) => [candidate.regime, getQualifiedExpenses(candidate)])).toEqual([
            ["AOTC", 0],
            ["LLC", 1000],
        ]);
    });

    it("ignores tax errors before selecting VITA fallback candidates", () => {
        const candidates = generate([[
            {aotcQualifiedExpenses: 0, errorCode: "ERR_BASE", errorMessage: "base failed"} as StudentExpenseCost,
            {aotcQualifiedExpenses: 1000, federalCost: 120, stateCost: 20, outOfScopeForVITA: true},
            {aotcQualifiedExpenses: 2000, errorCode: "ERR_NEXT", errorMessage: "next failed"} as StudentExpenseCost,
        ]], {stayWithinVitaScope: true})[0];

        expect(candidates.map(getQualifiedExpenses)).toEqual([1000]);
    });

    it("generates all AOTC points", () => {
        const candidates = generate([[
            {aotcQualifiedExpenses: 0, federalCost: 100, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 1000, federalCost: 110, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 2000, federalCost: 120, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 3000, federalCost: 120, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 4000, federalCost: 140, stateCost: 0, outOfScopeForVITA: false},
        ]])[0];

        expect(candidates.map(getQualifiedExpenses)).toEqual([0, 1000, 2000, 3000, 4000]);
    });

    it("records the student index for each candidate", () => {
        const candidates = generate([
            [{aotcQualifiedExpenses: 1000, federalCost: 100, stateCost: 0, outOfScopeForVITA: false}],
            [{llcQualifiedExpenses: 1000, federalCost: 120, stateCost: 0, outOfScopeForVITA: false}],
        ]);

        expect(candidates.map((studentCandidates) => studentCandidates.map(({studentIndex}) => studentIndex)))
            .toEqual([[0], [1]]);
    });

    it("keeps fractional AOTC benefits for optimization", () => {
        const [candidate] = generate([[
            {aotcQualifiedExpenses: 3001, federalCost: 100, stateCost: 0, outOfScopeForVITA: false},
        ]], {input: {agi: 162_000, students: []}})[0];

        expect(candidate.adjustedBenefit).toBeCloseTo(2026.225);
        expect(candidate.refundableBenefit).toBeCloseTo(811.09);
    });

    it("keeps fractional benefits and excludes LLC opportunity cost from refundable AOTC", () => {
        const students = generate([
            [
                {aotcQualifiedExpenses: 2004, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {llcQualifiedExpenses: 2501, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            ],
            [
                {aotcQualifiedExpenses: 2004, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {llcQualifiedExpenses: 2501, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            ],
        ], {input: {agi: 175_000, students: []}});

        const aotcCandidates = students.flat().filter(({regime}) => regime === "AOTC");
        const llcCandidates = students.flat().filter(({regime}) => regime === "LLC");

        expect(aotcCandidates.map(({adjustedBenefit}) => adjustedBenefit)).toEqual([376.2, 376.2]);
        expect(aotcCandidates.reduce((total, {adjustedBenefit}) => total + adjustedBenefit, 0)).toBe(752.4);
        aotcCandidates.forEach(({refundableBenefit}) => expect(refundableBenefit).toBeCloseTo(201.1));
        expect(aotcCandidates.reduce((total, {refundableBenefit}) => total + refundableBenefit, 0))
            .toBeCloseTo(402.2);
        llcCandidates.forEach(({adjustedBenefit}) => expect(adjustedBenefit).toBeCloseTo(126.05));
        expect(llcCandidates.reduce((total, {adjustedBenefit}) => total + adjustedBenefit, 0)).toBeCloseTo(252.1);
    });

    it("treats all AOTC as nonrefundable for refundable-ineligible claimants", () => {
        const [, candidate] = generate([[
            {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 3000, federalCost: 15, stateCost: 5, outOfScopeForVITA: false},
        ]], {input: {agi: 80_000, refundableIneligible: true, students: []}})[0];

        expect(candidate.nonrefundableCredit).toBe(2250);
        expect(candidate.adjustedBenefit).toBe(2231);
        expect(candidate.refundableBenefit).toBe(-19);
    });

    it("applies LLC opportunity cost separately from the base cost", () => {
        const candidates = generate([[
            {aotcQualifiedExpenses: 0, federalCost: 100, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 2000, federalCost: 160, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 1000, federalCost: 125, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 3000, federalCost: 150, stateCost: 0, outOfScopeForVITA: false},
        ]])[0];

        expect(candidates.map((candidate) =>
            [
                candidate.regime,
                getQualifiedExpenses(candidate),
                candidate.cost,
                candidate.adjustedBenefit,
                candidate.refundableBenefit,
            ],
        )).toEqual([
            ["AOTC", 0, -26, -174, 26],
            ["AOTC", 2000, 34, 1766, 766],
            ["LLC", 1000, -1, 201, 1],
            ["LLC", 3000, 24, 576, -24],
        ]);
    });

    it("adds base-cost LLC reductions to support every selection under the shared cap", () => {
        const llcCandidates = generate([
            [{llcQualifiedExpenses: 7000, federalCost: 100, stateCost: 0, outOfScopeForVITA: false}],
            [{llcQualifiedExpenses: 7000, federalCost: 200, stateCost: 0, outOfScopeForVITA: false}],
            [{llcQualifiedExpenses: 7000, federalCost: 300, stateCost: 0, outOfScopeForVITA: false}],
        ]).map((candidates) => candidates.filter(({regime}) => regime === "LLC"));

        expect(llcCandidates.map((candidates) => candidates.map(({llcExpenses}) => llcExpenses)))
            .toEqual([[7000, 3000, 0], [7000, 3000, 0], [7000, 3000, 0]]);
        llcCandidates.forEach((candidates) => {
            expect(new Set(candidates.map(({cost}) => cost))).toEqual(new Set([-1]));
        });

        for (let selection = 1; selection < 1 << llcCandidates.length; selection++) {
            const selectedStudents = llcCandidates.filter((_, studentIndex) => selection & (1 << studentIndex));
            let possibleExpenseTotals = [0];
            for (const studentCandidates of selectedStudents) {
                possibleExpenseTotals = possibleExpenseTotals.flatMap((total) =>
                    studentCandidates
                        .map(({llcExpenses}) => total + llcExpenses)
                        .filter((total) => total <= rules2026.llc!.qualifiedExpenseCap),
                );
            }

            expect(Math.max(...possibleExpenseTotals)).toBe(
                Math.min(rules2026.llc!.qualifiedExpenseCap, selectedStudents.length * 7000),
            );
        }
    });

    it("generates synthetic LLC points from the calculated expense constraint", () => {
        const result = generateResult([
            [{llcQualifiedExpenses: 5000, federalCost: 100, stateCost: 0, outOfScopeForVITA: false}],
            [{llcQualifiedExpenses: 1, federalCost: 200, stateCost: 0, outOfScopeForVITA: false}],
            [{llcQualifiedExpenses: 2, federalCost: 300, stateCost: 0, outOfScopeForVITA: false}],
        ], {maxHeadroom: 1000});

        expect(result.maxConstraints.llcExpenses).toBe(5000);
        expect(result.candidates[0]
            .filter(({regime}) => regime === "LLC")
            .slice(0, 4)
            .map(({llcExpenses}) => llcExpenses),
        ).toEqual([5000, 4999, 4998, 4997]);
        expect(result.candidates[0]
            .filter(({regime}) => regime === "LLC")
            .every(({studentExpense}) => studentExpense.llcQualifiedExpenses === 5000),
        ).toBe(true);
    });

    it("removes LLC points above the statutory expense cap", () => {
        const candidates = generate([[
            {llcQualifiedExpenses: 12000, federalCost: 100, stateCost: 0, outOfScopeForVITA: false},
            {
                llcQualifiedExpenses: rules2026.llc!.qualifiedExpenseCap,
                federalCost: 150,
                stateCost: 0,
                outOfScopeForVITA: false
            },
            {llcQualifiedExpenses: 14000, federalCost: 200, stateCost: 0, outOfScopeForVITA: false},
        ]])[0];
        const llcCandidates = candidates.filter(({regime}) => regime === "LLC");

        expect(llcCandidates.map(({studentExpense, llcExpenses, cost}) => ({
            studentExpense,
            llcExpenses,
            cost
        }))).toEqual([
            {studentExpense: {llcQualifiedExpenses: 12000}, llcExpenses: rules2026.llc!.qualifiedExpenseCap, cost: -1},
        ]);
    });

    it("removes non-base LLC points above the statutory expense cap", () => {
        const candidates = generate([[
            {llcQualifiedExpenses: 8000, federalCost: 100, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 12000, federalCost: 150, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 9000, federalCost: 125, stateCost: 0, outOfScopeForVITA: false},
        ]])[0].filter(({regime}) => regime === "LLC");

        expect(candidates.map(({llcExpenses}) => llcExpenses)).toEqual([8000, 9000]);
    });

    it("generates LLC reductions for every combination of other students' base expenses", () => {
        const candidates = generate([
            [{llcQualifiedExpenses: 10000, federalCost: 100, stateCost: 0, outOfScopeForVITA: false}],
            [{llcQualifiedExpenses: 1, federalCost: 20, stateCost: 0, outOfScopeForVITA: false}],
            [{llcQualifiedExpenses: 2, federalCost: 30, stateCost: 0, outOfScopeForVITA: false}],
        ]);
        const firstStudentLlcCandidates = candidates[0].filter(({regime}) => regime === "LLC");

        expect(firstStudentLlcCandidates.map(({llcExpenses}) => llcExpenses))
            .toEqual([10000, 9999, 9998, 9997]);
        expect(firstStudentLlcCandidates.map(({cost}) => cost)).toEqual([-1, -1, -1, -1]);
        expect(firstStudentLlcCandidates.map(({studentExpense}) => studentExpense))
            .toEqual(Array.from({length: 4}, () => ({llcQualifiedExpenses: 10000})));
    });

    it("returns an LLC expense limit based on headroom and phaseout only when needed", () => {
        const expenseLimited = generateResult([
            [{llcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false}],
            [{llcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false}],
        ], {input: {agi: 165_000, students: []}, maxHeadroom: 1000});
        const constraintNotNeeded = generateResult([[
            {llcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
        ]], {input: {agi: 165_000, students: []}, maxHeadroom: 1000});

        expect(expenseLimited.maxConstraints.llcExpenses).toBeCloseTo(1000 / (0.2 * 0.75));
        expect(constraintNotNeeded.maxConstraints.llcExpenses).toBeUndefined();
        expect(constraintNotNeeded.candidates[0]
            .filter(({regime}) => regime === "LLC")
            .map(({llcExpenses}) => llcExpenses),
        ).toEqual([0, 4000]);
    });

    it("caps the LLC expense limit at the statutory cap", () => {
        const result = generateResult([
            [{llcQualifiedExpenses: 7000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false}],
            [{llcQualifiedExpenses: 7000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false}],
        ], {maxHeadroom: 10_000});

        expect(result.maxConstraints.llcExpenses).toBe(rules2026.llc!.qualifiedExpenseCap);
    });

    it("returns the nonrefundable headroom limit only when candidates can reach it", () => {
        const expenseCosts: StudentExpenseCost[][] = [0, 1].map(() => [
            {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
        ]);
        const notReachable = generateResult(expenseCosts, {maxHeadroom: 5000});
        const reachable = generateResult(expenseCosts, {maxHeadroom: 4000});

        expect(notReachable.maxConstraints.nonrefundableCredit).toBeUndefined();
        expect(reachable.maxConstraints.nonrefundableCredit).toBe(4000);
    });

    it("caps the base LLC point above the calculated headroom limit", () => {
        const result = generateResult([[
            {llcQualifiedExpenses: 7000, federalCost: 100, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 4000, federalCost: 150, stateCost: 0, outOfScopeForVITA: false},
        ]], {maxHeadroom: 1000});
        const llcCandidates = result.candidates[0].filter(({regime}) => regime === "LLC");

        expect(result.maxConstraints.llcExpenses).toBeUndefined();
        expect(llcCandidates.map(({llcExpenses, cost}) => ({llcExpenses, cost}))).toEqual([
            {llcExpenses: 5000, cost: -1},
        ]);
        expect(llcCandidates.map(({studentExpense}) => studentExpense)).toEqual([
            {llcQualifiedExpenses: 7000},
        ]);
    });

    it("generates nonrefundable-cap synthetic points for AOTC and LLC", () => {
        const result = generateResult([
            [
                {aotcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            ],
            [
                {aotcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            ],
        ], {maxHeadroom: 2500});
        const studentAotcCandidates = result.candidates[0].filter(({regime}) => regime === "AOTC");
        const baseAotcCandidate = studentAotcCandidates.find(({studentExpense}) =>
            studentExpense.aotcQualifiedExpenses === 4000,
        )!;
        const reducedAotcCandidate = studentAotcCandidates.find(({nonrefundableCredit, studentExpense}) =>
            nonrefundableCredit === 500 && studentExpense.aotcQualifiedExpenses === 4000,
        );
        const reducedLlcCandidate = result.candidates[1].find(({nonrefundableCredit, regime}) =>
            regime === "LLC" && nonrefundableCredit === 1000,
        );

        expect(result.maxConstraints.nonrefundableCredit).toBe(2500);
        expect(reducedAotcCandidate).toEqual(expect.objectContaining({
            nonrefundableCredit: 500,
            refundableBenefit: baseAotcCandidate.refundableBenefit,
            cost: baseAotcCandidate.cost,
            adjustedBenefit: 500 + baseAotcCandidate.refundableBenefit,
        }));
        expect(reducedLlcCandidate).toEqual(expect.objectContaining({
            nonrefundableCredit: 1000,
            studentExpense: {llcQualifiedExpenses: 10_000},
            llcExpenses: 10_000,
            cost: -1,
            adjustedBenefit: 1001,
        }));
    });

    it("uses other candidate credit amounts when generating nonrefundable-cap points", () => {
        const result = generateResult([
            [
                {llcQualifiedExpenses: 3000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {llcQualifiedExpenses: 5000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            ],
            [
                {llcQualifiedExpenses: 3000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {llcQualifiedExpenses: 5000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            ],
        ], {maxHeadroom: 1000});
        const syntheticCandidate = result.candidates[0].find(({nonrefundableCredit, regime, studentExpense}) =>
            regime === "LLC" &&
            nonrefundableCredit === 400 &&
            studentExpense.llcQualifiedExpenses === 5000,
        );

        expect(syntheticCandidate).toEqual(expect.objectContaining({
            nonrefundableCredit: 400,
            llcExpenses: 5000,
            cost: -1,
            adjustedBenefit: 401,
        }));
    });
});