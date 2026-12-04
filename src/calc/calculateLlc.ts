import type {FederalTaxRules} from "./calculateTaxes.js";
import {round} from "./round.js";

export interface LlcRules {
    qualifiedExpenseCap: number       // 10000
    creditRate: number                // 0.2
    phaseoutStart: number             // 80000 (Single/HOH) / 160000 (MFJ)
    phaseoutRange: number             // 10000 (Single/HOH) / 20000 (MFJ)
}

export interface LlcStudentInput {
    llcQualifiedExpenses: number
}

export interface LlcInput {
    agi: number
    students: LlcStudentInput[]
}

export interface LlcResult {
    nonrefundableCredit: number
}

export function calculateLlc(rules: FederalTaxRules, input: LlcInput): LlcResult {
    if (!rules.llc) {
        return {nonrefundableCredit: 0};
    }

    const llcQualifiedExpenses = input.students.reduce(
        (total, student) => total + student.llcQualifiedExpenses,
        0,
    );
    let credit = round(Math.min(llcQualifiedExpenses, rules.llc.qualifiedExpenseCap) * rules.llc.creditRate);

    if (input.agi > rules.llc.phaseoutStart) {
        const excessAgi = input.agi - rules.llc.phaseoutStart;
        const rangeLeft = Math.max(0, rules.llc.phaseoutRange - excessAgi);
        const inclusionFactor = round((rangeLeft * 1000) / rules.llc.phaseoutRange) / 1000.0;
        credit = round(credit * inclusionFactor);
    }

    return {nonrefundableCredit: credit};
}