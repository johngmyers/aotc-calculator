import {describe, expect, it} from 'vitest';
// @ts-ignore
import {calculateLlc} from "../../src/calc/calculateLlc";
// @ts-ignore
import {FederalTaxRules} from "../../src/calc/calculateTaxes";

describe("calculateLlc", () => {
    const rules: FederalTaxRules = {
        brackets: [],
        llc: {
            qualifiedExpenseCap: 10000,
            creditRate: 0.2,
            phaseoutStart: 80000,
            phaseoutRange: 10000,
        },
    };

    it("returns no credit when there are no qualified expenses", () => {
        const result = calculateLlc(rules, {agi: 0, students: [{llcQualifiedExpenses: 0}]});

        expect(result).toEqual({nonrefundableCredit: 0});
    });

    it("calculates 20 percent of qualified expenses", () => {
        const result = calculateLlc(rules, {agi: 0, students: [{llcQualifiedExpenses: 1000}]});

        expect(result).toEqual({nonrefundableCredit: 200});
    });

    it("caps qualified expenses across all students", () => {
        const result = calculateLlc(rules, {
            agi: 0,
            students: [{llcQualifiedExpenses: 6000}, {llcQualifiedExpenses: 6000}],
        });

        expect(result).toEqual({nonrefundableCredit: 2000});
    });

    it("does not phase out credit at the phaseout start", () => {
        const result = calculateLlc(rules, {agi: 80000, students: [{llcQualifiedExpenses: 10000}]});

        expect(result).toEqual({nonrefundableCredit: 2000});
    });

    it("halves credit at the midpoint of the phaseout range", () => {
        const result = calculateLlc(rules, {agi: 85000, students: [{llcQualifiedExpenses: 10000}]});

        expect(result).toEqual({nonrefundableCredit: 1000});
    });

    it("zeroes credit at the end of the phaseout range", () => {
        const result = calculateLlc(rules, {agi: 90000, students: [{llcQualifiedExpenses: 10000}]});

        expect(result).toEqual({nonrefundableCredit: 0});
    });

    it("returns no credit when LLC rules are unavailable", () => {
        const result = calculateLlc({brackets: []}, {agi: 0, students: [{llcQualifiedExpenses: 10000}]});

        expect(result).toEqual({nonrefundableCredit: 0});
    });

    it("ignores AOTC-only student expenses", () => {
        const result = calculateLlc(rules, {
            agi: 0,
            students: [
                {aotcQualifiedExpenses: 5000},
                {llcQualifiedExpenses: 1000},
            ],
        });

        expect(result).toEqual({nonrefundableCredit: 200});
    });
});