import {FilingStatus} from "../rules/federal.js";
import {MessageKey, Translator} from "./i18n.js";

export const FILING_STATUS_ORDER: readonly FilingStatus[] = ["single", "hoh", "mfj", "mfs", "qss"];

export const FILING_STATUS_LABEL_KEYS: Record<FilingStatus, MessageKey> = {
    single: "filingStatusSingle",
    hoh: "filingStatusHoh",
    mfj: "filingStatusMfj",
    mfs: "filingStatusMfs",
    qss: "filingStatusQss",
};

interface FilingStatusControlProps {
    id: string
    labelKey: MessageKey
    value: FilingStatus
    onChange: (value: FilingStatus) => void
    isDependent?: boolean
    t: Translator
}

export function FilingStatusControl({id, labelKey, value, onChange, isDependent = false, t}: FilingStatusControlProps) {
    const statuses = isDependent
        ? FILING_STATUS_ORDER.filter((status) => status !== "mfj" && status !== "qss")
        : FILING_STATUS_ORDER;

    return <>
        <label htmlFor={id}>{t(labelKey)}</label>{" "}
        <select
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value as FilingStatus)}
        >
            {statuses.map((status) => (
                <option key={status} value={status}>
                    {t(FILING_STATUS_LABEL_KEYS[status])}
                </option>
            ))}
        </select>
    </>;
}