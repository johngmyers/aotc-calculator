import type {StateLineRevision} from "./stateLines.js";

export const CALIFORNIA_LINE_REVISION_2026: StateLineRevision = {
    agiAdditions: {
        refs: [
            {kind: "form", form: "540", line: "16"},
        ],
    },
    agiSubtractions: {
        refs: [
            {kind: "form", form: "540", line: "14"},
            {kind: "form", form: "540A", line: "14g"},
        ],
    },
    medicalExpenseAdditions: "californiaMedicalExpenseAdditionsTooltip",
    miscellaneousExpenseAdditions: {
        refs: [
            {kind: "schedule", form: "CA (540)", part: "II", line: "22"},
        ],
    },
    saltSubtractions: {
        refs: [
            {kind: "schedule", form: "CA (540)", part: "II", line: "5a", column: "B"},
        ],
    },
    otherItemizedExpenseAdditions: {
        additive: true,
        refs: [
            {kind: "schedule", form: "CA (540)", part: "II", line: "10", column: "C"},
            {kind: "schedule", form: "CA (540)", part: "II", line: "15", column: "C"},
            {kind: "schedule", form: "CA (540)", part: "II", line: "16", column: "C"},
        ],
    },
    otherItemizedExpenseSubtractions: {
        additive: true,
        refs: [
            {kind: "schedule", form: "CA (540)", part: "II", line: "10", column: "B"},
            {kind: "schedule", form: "CA (540)", part: "II", line: "15", column: "B"},
            {kind: "schedule", form: "CA (540)", part: "II", line: "16", column: "B"},
        ],
    },
    parentTaxableIncome: {
        refs: [
            {kind: "form", form: "FTB 3800", part: "II", line: "6"},
        ],
    },
} as const;