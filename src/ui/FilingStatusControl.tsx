import {useEffect, useState} from "react";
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

type FilingStatusControlProps = {
    id: string
    labelKey: MessageKey
    onChange: (value: FilingStatus) => void
    isDependent?: boolean
    t: Translator
} & (
    | { value: FilingStatus; federalValue?: never }
    | { value?: never; federalValue: FilingStatus }
    );

const SAME_AS_FEDERAL = "sameAsFederal";

export function FilingStatusControl(props: FilingStatusControlProps) {
    const {id, labelKey, onChange, isDependent = false, t} = props;
    const isStateMode = "federalValue" in props;
    const federalValue = isStateMode ? props.federalValue : undefined;
    const [stateSelection, setStateSelection] = useState<FilingStatus | typeof SAME_AS_FEDERAL>(SAME_AS_FEDERAL);
    const value = isStateMode ? stateSelection : props.value;
    const statuses = isDependent
        ? FILING_STATUS_ORDER.filter((status) => status !== "mfj" && status !== "qss")
        : FILING_STATUS_ORDER;

    useEffect(() => {
        if (isStateMode) {
            onChange(stateSelection === SAME_AS_FEDERAL ? federalValue! : stateSelection);
        }
    }, [federalValue, isStateMode, onChange, stateSelection]);

    return <>
        <label htmlFor={id}>{t(labelKey)}</label>{" "}
        <select
            id={id}
            value={value}
            onChange={(e) => {
                if (isStateMode) {
                    setStateSelection(e.target.value as FilingStatus | typeof SAME_AS_FEDERAL);
                } else {
                    onChange(e.target.value as FilingStatus);
                }
            }}
        >
            {isStateMode && <option value={SAME_AS_FEDERAL}>{t("sameAsFederal")}</option>}
            {statuses.map((status) => (
                <option key={status} value={status}>
                    {t(FILING_STATUS_LABEL_KEYS[status])}
                </option>
            ))}
        </select>
    </>;
}