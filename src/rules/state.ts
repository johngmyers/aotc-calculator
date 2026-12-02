import {TaxBrackets, TaxRules} from "../calc/calculateTaxes.js";
import {FederalTaxYear, FilingStatus} from "./federal.js";
import {CaliforniaRules} from "./california.js";

export interface StateUiBehaviors {
    noTax?: boolean;
    medicalExpenseAddition?: boolean;
    miscellaneousExpenseAdditions?: boolean;
    saltSubtractions?: boolean;
    otherItemizedExpenseAdditions?: boolean;
    otherItemizedExpenseSubtractions?: boolean;
}

const BRACKETS_NO_TAX: TaxBrackets = [
    {rate: 0, until: Infinity},
] as const;

const UI_BEHAVIORS_NO_TAX: StateUiBehaviors = {
    noTax: true,
} as const;

export const TAX_RULE_NO_TAX: Record<FilingStatus, StateTaxRules> = {
    single: {
        brackets: BRACKETS_NO_TAX,
        ui: UI_BEHAVIORS_NO_TAX,
    },
    mfj: {
        brackets: BRACKETS_NO_TAX,
        ui: UI_BEHAVIORS_NO_TAX,
    },
    qss: {
        brackets: BRACKETS_NO_TAX,
        ui: UI_BEHAVIORS_NO_TAX,
    },
    mfs: {
        brackets: BRACKETS_NO_TAX,
        ui: UI_BEHAVIORS_NO_TAX,
    },
    hoh: {
        brackets: BRACKETS_NO_TAX,
        ui: UI_BEHAVIORS_NO_TAX,
    },
} as const;

export type State = "AK" | "CA" | "FL" | "NH" | "NV" | "SD" | "TN" | "TX" | "WA" | "WY";

export interface StateTaxRules extends TaxRules {
    ui: StateUiBehaviors;
}

const NO_TAX_STATES_2025: Partial<Record<State, Record<FilingStatus, StateTaxRules>>> = {
    AK: TAX_RULE_NO_TAX,
    FL: TAX_RULE_NO_TAX,
    NH: TAX_RULE_NO_TAX,
    NV: TAX_RULE_NO_TAX,
    SD: TAX_RULE_NO_TAX,
    TN: TAX_RULE_NO_TAX,
    TX: TAX_RULE_NO_TAX,
    WA: TAX_RULE_NO_TAX,
    WY: TAX_RULE_NO_TAX,
} as const;

export const StateRules: Record<FederalTaxYear, Partial<Record<State, Record<FilingStatus, StateTaxRules>>>> = {
    2026: {
        ...NO_TAX_STATES_2025,
        CA: CaliforniaRules[2026],
    },
    2027: {
        ...NO_TAX_STATES_2025,
    },
} as const;
