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
    medicalExpenseAdditions: {
        refs: [
            {kind: "schedule", form: "CA (540)", part: "II", line: "4", column: "C"},
        ],
    },
    miscellaneousExpenseAdditions: {
        refs: [
            {kind: "schedule", form: "CA (540)", part: "II", line: "22"},
        ],
    },
} as const;