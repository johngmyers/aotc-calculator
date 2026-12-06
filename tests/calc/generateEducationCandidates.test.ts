import {describe, expect, it} from "vitest";
import {FederalRules} from "../../src/rules/federal.js";
import {
    generateEducationCandidates,
    type EducationCreditCandidate,
} from "../../src/calc/generateEducationCandidates.js";
import {pruneDominatedEducationCandidates} from "../../src/calc/pruneEducationCandidates.js";
import type {StudentExpenseCost} from "../../src/calc/optimizeEducation.js";

const rules2026 = FederalRules[2026].mfj!;

function generate(
    expenseCosts: readonly (readonly StudentExpenseCost[])[],
    overrides: Partial<Parameters<typeof generateEducationCandidates>[0]> = {},
): EducationCreditCandidate[][] {
    return generateEducationCandidates({
        rules: rules2026,
        input: {agi: 80_000, students: []},
        stayWithinVitaScope: false,
        expenseCosts,
        ...overrides,
    });
}

function getQualifiedExpenses(candidate: EducationCreditCandidate): number {
    return candidate.studentExpense.aotcQualifiedExpenses ?? candidate.studentExpense.llcQualifiedExpenses!;
}

describe("generateEducationCandidates", () => {
    it("calculates AOTC benefits and tax costs without adding a NONE candidate", () => {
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
        candidates.forEach((candidate) => {
            expect(candidate).not.toHaveProperty("rawExpenses");
            expect(candidate).not.toHaveProperty("aotcCredit");
        });
        expect(candidates.map(({regime}) => regime)).not.toContain("NONE");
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
        expect(candidates[0]).not.toHaveProperty("baseBenefit");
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

    it("keeps fractional post-phaseout benefits across students", () => {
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
        aotcCandidates.forEach(({refundableBenefit}) => expect(refundableBenefit).toBeCloseTo(76.05));
        expect(aotcCandidates.reduce((total, {refundableBenefit}) => total + refundableBenefit, 0))
            .toBeCloseTo(152.1);
        llcCandidates.forEach(({adjustedBenefit}) => expect(adjustedBenefit).toBeCloseTo(126.05));
        expect(llcCandidates.reduce((total, {adjustedBenefit}) => total + adjustedBenefit, 0)).toBeCloseTo(252.1);
    });

    it("prunes dominated points separately while retaining flat-cost plateau points", () => {
        const candidates = generate([[
            {aotcQualifiedExpenses: 0, federalCost: 100, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 1000, federalCost: 110, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 2000, federalCost: 120, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 3000, federalCost: 120, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 4000, federalCost: 140, stateCost: 0, outOfScopeForVITA: false},
        ]], {
            rules: {
                ...rules2026,
                aotc: {...rules2026.aotc!, secondTierRate: 0},
            },
        })[0];

        expect(pruneDominatedEducationCandidates(candidates).map(getQualifiedExpenses))
            .toEqual([0, 1000, 2000, 3000]);
    });

    it("only prunes dominated points with the same nonrefundable credit amount", () => {
        const candidates = generate([[
            {llcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 8000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 10000, federalCost: 2000, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 11000, federalCost: 2200, stateCost: 0, outOfScopeForVITA: false},
        ]])[0];

        expect(pruneDominatedEducationCandidates(candidates).map(getQualifiedExpenses))
            .toEqual([0, 8000, 10000]);
    });

    it("prunes the lowest LLC point when a later point dominates it", () => {
        const candidates = generate([[
            {llcQualifiedExpenses: 10000, federalCost: 1000, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 11000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
        ]])[0];

        expect(pruneDominatedEducationCandidates(candidates).map(getQualifiedExpenses))
            .toEqual([11000]);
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

    it("uses separate AOTC and LLC baselines", () => {
        const candidates = generate([[
            {aotcQualifiedExpenses: 0, federalCost: 100, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 2000, federalCost: 160, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 1000, federalCost: 125, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 3000, federalCost: 150, stateCost: 0, outOfScopeForVITA: false},
        ]])[0];

        expect(candidates.map((candidate) =>
            [candidate.regime, getQualifiedExpenses(candidate), candidate.cost, candidate.adjustedBenefit],
        )).toEqual([
            ["AOTC", 0, 174, -174],
            ["AOTC", 2000, 234, 1766],
            ["LLC", 1000, -1, 201],
            ["LLC", 3000, 24, 576],
        ]);
    });
});