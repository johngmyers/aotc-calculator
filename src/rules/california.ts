import {TaxBrackets} from "../calc/calculateTaxes.js";
import {FederalTaxYear, FilingStatus} from "./federal.js";
import {StateTaxRules, StateUiBehaviors} from "./state.js";

// NOTE FOR FUTURE AI ASSISTANTS ADDING NEW TAX YEARS / BRACKETS:
// 1. California adjusts its 9 statutory bracket thresholds (1% through 12.3%) annually
//    for CCPI inflation—typically published by the FTB in the fall of that tax year
//    (for example, 2026 brackets were published in October 2026). Do not extrapolate
//    or carry forward prior-year thresholds for an unpublished tax year.
// 2. Fold the unindexed +1% Mental Health Services Tax/surcharge above $1,000,000 of
//    taxable income directly into the bracket segments (`rate + 0.01` above 1_000_000)
//    since `calculateTaxes` is a bracket walker. Split any bracket that straddles
//    1_000_000 at `until: 1_000_000` so the surcharge applies only above $1M.
// 3. Keep `until` values strictly monotonically increasing with no duplicate upper bounds.

const CA_UI_BEHAVIORS_2026: StateUiBehaviors = {
    adjustAgi: true,
} as const;

const CA_2026_SINGLE_MFS_BRACKETS: TaxBrackets = [
    {rate: 0.01, until: 11_456},
    {rate: 0.02, until: 27_157},
    {rate: 0.04, until: 42_861},
    {rate: 0.06, until: 59_498},
    {rate: 0.08, until: 75_197},
    {rate: 0.093, until: 384_109},
    {rate: 0.103, until: 460_927},
    {rate: 0.113, until: 768_213},
    {rate: 0.123, until: 1_000_000},
    {rate: 0.133, until: Infinity},
] as const;

const CA_2026_MFJ_QSS_BRACKETS: TaxBrackets = [
    {rate: 0.01, until: 22_912},
    {rate: 0.02, until: 54_314},
    {rate: 0.04, until: 85_722},
    {rate: 0.06, until: 118_996},
    {rate: 0.08, until: 150_394},
    {rate: 0.093, until: 768_218},
    {rate: 0.103, until: 921_854},
    {rate: 0.113, until: 1_000_000},
    {rate: 0.123, until: 1_536_426},
    {rate: 0.133, until: Infinity},
] as const;

const CA_2026_HOH_BRACKETS: TaxBrackets = [
    {rate: 0.01, until: 22_927},
    {rate: 0.02, until: 54_316},
    {rate: 0.04, until: 70_018},
    {rate: 0.06, until: 86_654},
    {rate: 0.08, until: 102_356},
    {rate: 0.093, until: 522_385},
    {rate: 0.103, until: 626_864},
    {rate: 0.113, until: 1_000_000},
    {rate: 0.123, until: 1_044_771},
    {rate: 0.133, until: Infinity},
] as const;

export const CaliforniaRules: Partial<Record<FederalTaxYear, Record<FilingStatus, StateTaxRules>>> = {
    2026: {
        single: {
            brackets: CA_2026_SINGLE_MFS_BRACKETS,
            ui: CA_UI_BEHAVIORS_2026,
        },
        mfj: {
            brackets: CA_2026_MFJ_QSS_BRACKETS,
            ui: CA_UI_BEHAVIORS_2026,
        },
        qss: {
            brackets: CA_2026_MFJ_QSS_BRACKETS,
            ui: CA_UI_BEHAVIORS_2026,
        },
        mfs: {
            brackets: CA_2026_SINGLE_MFS_BRACKETS,
            ui: CA_UI_BEHAVIORS_2026,
        },
        hoh: {
            brackets: CA_2026_HOH_BRACKETS,
            ui: CA_UI_BEHAVIORS_2026,
        },
    },
} as const;
