import {describe, expect, it, vi} from "vitest";
import solver from "javascript-lp-solver";
import type {Model, SolveResult} from "javascript-lp-solver";
import {FederalRules} from "../../src/rules/federal.js";
import {
    areStudentExpenseCostsEqual,
    optimizeEducation,
    type BaseAotcExpenseCost,
    type OptimizeEducationParams,
    type StudentExpenseCost,
    type StudentExpenseCosts,
} from "../../src/calc/optimizeEducation.js";

const rules2026 = FederalRules[2026].mfj!;

function baseParams(
    overrides: Partial<OptimizeEducationParams> = {},
): OptimizeEducationParams {
    return {
        rules: rules2026,
        tiMinusNonrefundable: 5000,
        stayWithinVitaScope: false,
        input: {
            agi: 80_000,
            refundableIneligible: false,
            students: [{aotcQualifiedExpenses: 0}],
        },
        expenseCosts: [
            [
                {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {aotcQualifiedExpenses: 2000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {aotcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            ],
        ],
        ...overrides,
    };
}

describe("areStudentExpenseCostsEqual", () => {
    it("returns true for identical valid and error entries and false on differences", () => {
        const a: StudentExpenseCost[] = [
            {aotcQualifiedExpenses: 1000, federalCost: 150, stateCost: 50, outOfScopeForVITA: false},
            {
                aotcQualifiedExpenses: 2000,
                errorCode: "ERR_TEST",
                errorMessage: "boom",
            } as StudentExpenseCost,
        ];
        const b: StudentExpenseCost[] = [
            {aotcQualifiedExpenses: 1000, federalCost: 150, stateCost: 50, outOfScopeForVITA: false},
            {
                aotcQualifiedExpenses: 2000,
                errorCode: "ERR_TEST",
                errorMessage: "boom",
            } as StudentExpenseCost,
        ];

        expect(areStudentExpenseCostsEqual(a, b)).toBe(true);
        expect(areStudentExpenseCostsEqual(a, b.slice(0, 1))).toBe(false);
        expect(
            areStudentExpenseCostsEqual(a, [
                {aotcQualifiedExpenses: 1000, federalCost: 150, stateCost: 100, outOfScopeForVITA: false},
                b[1],
            ]),
        ).toBe(false);
    });

    it("compares standalone LLC expense entries", () => {
        const a: StudentExpenseCost = {
            llcQualifiedExpenses: 1000,
            federalCost: 150,
            stateCost: 50,
            outOfScopeForVITA: false,
        };
        const b: StudentExpenseCost = {...a};

        expect(areStudentExpenseCostsEqual([a], [b])).toBe(true);
        expect(areStudentExpenseCostsEqual([a], [{...b, llcQualifiedExpenses: 2000}])).toBe(false);
        expect(
            areStudentExpenseCostsEqual([a], [
                {aotcQualifiedExpenses: 0, federalCost: 150, stateCost: 50, outOfScopeForVITA: false},
            ]),
        ).toBe(false);
    });

    it("treats equal expense amounts in different categories as unequal", () => {
        const llc: StudentExpenseCost = {
            llcQualifiedExpenses: 0,
            federalCost: 150,
            stateCost: 50,
            outOfScopeForVITA: false,
        };
        const aotc: StudentExpenseCost = {
            aotcQualifiedExpenses: 0,
            federalCost: 150,
            stateCost: 50,
            outOfScopeForVITA: false,
        };

        expect(areStudentExpenseCostsEqual([llc], [aotc])).toBe(false);
    });

    it("returns false when comparing a TaxError entry against a non-error entry", () => {
        const errPoint = {
            aotcQualifiedExpenses: 1000,
            errorCode: "E1",
            errorMessage: "fail",
        } as StudentExpenseCost;
        const okPoint: StudentExpenseCost = {
            aotcQualifiedExpenses: 1000,
            federalCost: 0,
            stateCost: 0,
            outOfScopeForVITA: false,
        };

        expect(areStudentExpenseCostsEqual([errPoint], [okPoint])).toBe(false);
    });
});

describe("optimizeEducation", () => {
    it("selects aotcQualifiedExpenses maximizing credit minus cost", () => {
        const res = optimizeEducation(
            baseParams({
                expenseCosts: [
                    [
                        {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        {aotcQualifiedExpenses: 2000, federalCost: 100, stateCost: 100, outOfScopeForVITA: false},
                        {aotcQualifiedExpenses: 4000, federalCost: 400, stateCost: 400, outOfScopeForVITA: false},
                    ],
                ],
            }),
        );

        expect(res.students).toEqual([{aotcQualifiedExpenses: 2000}]);
    });

    it("skips out-of-scope options when stayWithinVitaScope is true", () => {
        const res = optimizeEducation(
            baseParams({
                stayWithinVitaScope: true,
                expenseCosts: [
                    [
                        {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        {aotcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: true},
                    ],
                ],
            }),
        );

        expect(res.students).toEqual([{aotcQualifiedExpenses: 0}]);
    });

    it("allows out-of-scope options when stayWithinVitaScope is false", () => {
        const res = optimizeEducation(
            baseParams({
                stayWithinVitaScope: false,
                expenseCosts: [
                    [
                        {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        {aotcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: true},
                    ],
                ],
            }),
        );

        expect(res.students).toEqual([{aotcQualifiedExpenses: 4000}]);
    });

    it("ignores TaxError entries during candidate evaluation", () => {
        const res = optimizeEducation(
            baseParams({
                expenseCosts: [
                    [
                        {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        {
                            aotcQualifiedExpenses: 4000,
                            errorCode: "CALC_ERR",
                            errorMessage: "invalid",
                        } as BaseAotcExpenseCost,
                        {aotcQualifiedExpenses: 2000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    ],
                ],
            }),
        );

        expect(res.students).toEqual([{aotcQualifiedExpenses: 2000}]);
    });

    it("clamps negative tiMinusNonrefundable to zero", () => {
        const negative = optimizeEducation(baseParams({tiMinusNonrefundable: -2500}));
        const zeroed = optimizeEducation(baseParams({tiMinusNonrefundable: 0}));

        expect(negative.students).toEqual(zeroed.students);
    });

    it("does not mutate the input object or its students array", () => {
        const params = baseParams({
            input: {
                agi: 80_000,
                refundableIneligible: false,
                students: [{aotcQualifiedExpenses: 1234}],
            },
        });
        const snapshot = structuredClone(params);

        optimizeEducation(params);

        expect(params).toEqual(snapshot);
    });

    it("falls back to the first candidate's aotcQualifiedExpenses when all candidates are out of scope", () => {
        const res = optimizeEducation(
            baseParams({
                stayWithinVitaScope: true,
                expenseCosts: [
                    [
                        {aotcQualifiedExpenses: 1500, federalCost: 200, stateCost: 0, outOfScopeForVITA: true},
                        {aotcQualifiedExpenses: 4000, federalCost: 500, stateCost: 0, outOfScopeForVITA: true},
                    ],
                ],
            }),
        );

        expect(res.students).toEqual([{aotcQualifiedExpenses: 1500}]);
    });

    it("falls back to the first candidate's aotcQualifiedExpenses when all candidates are TaxError entries", () => {
        const res = optimizeEducation(
            baseParams({
                expenseCosts: [
                    [
                        {
                            aotcQualifiedExpenses: 1200,
                            errorCode: "ERR_A",
                            errorMessage: "first failed",
                        } as BaseAotcExpenseCost,
                        {
                            aotcQualifiedExpenses: 3600,
                            errorCode: "ERR_B",
                            errorMessage: "second failed",
                        } as StudentExpenseCost,
                    ],
                ],
            }),
        );

        expect(res.students).toEqual([{aotcQualifiedExpenses: 1200}]);
    });

    it("selects the best credit when the base AOTC expense is first", () => {
        const res = optimizeEducation(
            baseParams({
                expenseCosts: [[
                    {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    {llcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    {aotcQualifiedExpenses: 2000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                ]],
            }),
        );

        expect(res.students).toEqual([{aotcQualifiedExpenses: 2000}]);
    });

    it("selects the LLC expense point with the greatest benefit", () => {
        const llcExpenseCosts: StudentExpenseCosts = [
            {llcQualifiedExpenses: 1000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 2000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
        ];
        const res = optimizeEducation(
            baseParams({
                expenseCosts: [llcExpenseCosts],
            }),
        );

        expect(res.students).toEqual([{llcQualifiedExpenses: 2000}]);
    });

    it("selects LLC expenses when their credit benefit exceeds the AOTC benefit", () => {
        const res = optimizeEducation(
            baseParams({
                expenseCosts: [[
                    {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    {aotcQualifiedExpenses: 1000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                ]],
            }),
        );

        expect(res.students).toEqual([{llcQualifiedExpenses: 10_000}]);
    });

    it("does not select an out-of-scope LLC point in VITA mode", () => {
        const res = optimizeEducation(
            baseParams({
                stayWithinVitaScope: true,
                expenseCosts: [[
                    {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: true},
                    {llcQualifiedExpenses: 5000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                ]],
            }),
        );

        expect(res.students).toEqual([{llcQualifiedExpenses: 5000}]);
    });

    it("prefers refundable AOTC when there is no nonrefundable tax headroom", () => {
        const res = optimizeEducation(
            baseParams({
                tiMinusNonrefundable: 0,
                expenseCosts: [[
                    {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    {aotcQualifiedExpenses: 1000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                ]],
            }),
        );

        expect(res.students).toEqual([{aotcQualifiedExpenses: 1000}]);
    });

    it("returns the source LLC expenses for points selected under the claimant-level expense cap", () => {
        const res = optimizeEducation(
            baseParams({
                tiMinusNonrefundable: 2000,
                expenseCosts: [
                    [{llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false}],
                    [{llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false}],
                ],
            }),
        );

        expect(res.students).toEqual([
            {llcQualifiedExpenses: 10_000},
            {llcQualifiedExpenses: 10_000},
        ]);
    });

    it("uses refundable-only AOTC benefit when the claimant is refund-eligible", () => {
        const expenseCosts: StudentExpenseCosts[] = [[
            {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            {aotcQualifiedExpenses: 4000, federalCost: 1002, stateCost: 0, outOfScopeForVITA: false},
        ]];
        const refundEligible = optimizeEducation(
            baseParams({tiMinusNonrefundable: 1000, expenseCosts}),
        );
        const refundIneligible = optimizeEducation(
            baseParams({
                tiMinusNonrefundable: 1000,
                input: {
                    agi: 80_000,
                    refundableIneligible: true,
                    students: [],
                },
                expenseCosts,
            }),
        );

        expect(refundEligible.students).toEqual([{aotcQualifiedExpenses: 4000}]);
        expect(refundIneligible.students).toEqual([{aotcQualifiedExpenses: 0}]);
    });

    it("allows refundable-only allocations that exactly fill nonrefundable headroom", () => {
        const res = optimizeEducation(
            baseParams({
                tiMinusNonrefundable: 999,
                expenseCosts: [[
                    {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    {aotcQualifiedExpenses: 1665, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                ]],
            }),
        );

        expect(res.students).toEqual([{aotcQualifiedExpenses: 1665}]);
    });

    it("considers AOTC when another LLC student's expenses already fill the cap", () => {
        const expenseCosts: StudentExpenseCosts[] = Array.from({length: 3}, () => [
            {aotcQualifiedExpenses: 500, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
        ]);
        const res = optimizeEducation(baseParams({tiMinusNonrefundable: 5000, expenseCosts}));

        expect(res.students.filter(({aotcQualifiedExpenses}) => aotcQualifiedExpenses === 500)).toHaveLength(2);
        expect(res.students.filter(({llcQualifiedExpenses}) => llcQualifiedExpenses === 10_000)).toHaveLength(1);
    });

    it("skips LLC limits above the selected count and runs the refundable pass once", () => {
        const expenseCosts: StudentExpenseCosts[] = [
            [
                {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {aotcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            ],
            [
                {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {aotcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            ],
            [
                {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {aotcQualifiedExpenses: 500, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
            ],
        ];
        const solverWithSolve = solver as unknown as { Solve: (model: Model) => SolveResult };
        const solveSpy = vi.spyOn(solverWithSolve, "Solve");

        try {
            const result = optimizeEducation(baseParams({tiMinusNonrefundable: 5000, expenseCosts}));

            expect(result.students).toEqual([
                {aotcQualifiedExpenses: 4000},
                {aotcQualifiedExpenses: 4000},
                {llcQualifiedExpenses: 10_000},
            ]);
            expect(solveSpy.mock.calls.map(([model]) => [
                model.optimize,
                (model.constraints.llcStudents as { max?: number } | undefined)?.max,
            ])).toEqual([
                ["refundableBenefit", 3],
                ["adjustedBenefit", 3],
                ["adjustedBenefit", 0],
            ]);
        } finally {
            solveSpy.mockRestore();
        }
    });

});