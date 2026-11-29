import {useId, useMemo} from "react";
import {type MessageKey, type Translator} from "./i18n.js";
import {FederalTaxYear} from "../rules/federal.js";
import {State, StateRules} from "../rules/state.js";

export interface StateSelectorProps {
    id?: string;
    name?: string;
    taxYear: FederalTaxYear;
    value: State;
    onValueChange: (state: State) => void;
    t: Translator;
    hidden?: boolean;
    disabled?: boolean;
    className?: string;
    "aria-label"?: string;
    "aria-labelledby"?: string;
    "aria-describedby"?: string;
}

export function getDefaultState(taxYear: FederalTaxYear): State {
    return StateRules[taxYear].CA ? "CA" : "FL";
}

export function StateSelector({
                                  id,
                                  name,
                                  taxYear,
                                  value,
                                  onValueChange,
                                  t,
                                  hidden,
                                  disabled,
                                  className,
                                  "aria-label": ariaLabel,
                                  "aria-labelledby": ariaLabelledBy,
                                  "aria-describedby": ariaDescribedBy,
                              }: StateSelectorProps) {
    const generatedId = useId();
    const selectId = id ?? generatedId;

    const options = useMemo(() => {
        const availableStates = Object.keys(StateRules[taxYear]) as State[];
        return availableStates
            .map((state) => ({
                value: state,
                label: t(`stateName${state}` as MessageKey),
            }))
            .sort((a, b) => a.label.localeCompare(b.label, t.getLocale()));
    }, [taxYear, t]);

    const isValidForYear = Boolean(StateRules[taxYear][value]);

    const combinedClassName = [
        "state-selector",
        !isValidForYear ? "state-selector--invalid" : "",
        className ?? "",
    ]
        .filter(Boolean)
        .join(" ");

    return (
        <span hidden={hidden} className="state-selector-wrapper">
            <select
                id={selectId}
                name={name}
                value={value}
                disabled={disabled}
                aria-label={ariaLabel}
                aria-labelledby={ariaLabelledBy}
                aria-describedby={ariaDescribedBy}
                aria-invalid={!isValidForYear ? true : undefined}
                onChange={(e) => onValueChange(e.target.value as State)}
                className={combinedClassName}
            >
                {!isValidForYear && (
                    <option value={value} disabled hidden>
                        {t(`stateName${value}` as MessageKey)}
                    </option>
                )}
                {options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                        {opt.label}
                    </option>
                ))}
            </select>
        </span>
    );
}
