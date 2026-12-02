import type {FederalTaxYear} from "./federal.js";
import type {FormLineRefs} from "./federalLines.js";
import {CALIFORNIA_LINE_REVISION_2026} from "./californiaLines.js";
import type {State} from "./state.js";

export type StateLineRevision = {
    agiAdditions?: FormLineRefs;
    agiSubtractions?: FormLineRefs;
    medicalExpenseAdditions?: FormLineRefs;
    miscellaneousExpenseAdditions?: FormLineRefs;
    saltSubtractions?: FormLineRefs;
    otherItemizedExpenseAdditions?: FormLineRefs;
    otherItemizedExpenseSubtractions?: FormLineRefs;
    parentTaxableIncome?: FormLineRefs;
}

export const NO_TAX_LINE_REVISION: StateLineRevision = {};

const STATE_LINE_REVISIONS: Record<FederalTaxYear, Partial<Record<State, StateLineRevision>>> = {
    2026: {
        CA: CALIFORNIA_LINE_REVISION_2026,
    },
    2027: {},
} as const;

export function getStateLineRevision(taxYear: FederalTaxYear, state: State): StateLineRevision {
    return STATE_LINE_REVISIONS[taxYear][state] ?? NO_TAX_LINE_REVISION;
}