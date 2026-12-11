import {ReactNode, useEffect, useId, useRef, useState} from "react";
import {MessageKey, TranslationVars, Translator} from "./i18n.js";
import {wrapNodes} from "./wrapNodes.js";
import {FederalRules, FederalTaxYear, FilingStatus} from "../rules/federal.js";
import {IntegerInput, valueRequired} from "./IntegerInput.js";
import {HelpTooltip} from "./HelpTooltip.js";
import {calculateTaxes, GrossIncome, TaxError} from "../calc/calculateTaxes.js";
import type {LlcRules} from "../calc/calculateLlc.js";
import {areStudentExpenseCostsEqual, StudentExpenseCost} from "../calc/optimizeEducation.js";
import {getFederalLineRevision} from "../rules/federalLines.js";
import {SubjectToKiddieTax} from "./SubjectToKiddieTax.js";
import {State, StateRules, StateTaxRules, TAX_RULE_NO_TAX} from "../rules/state.js";
import {getStateLineRevision} from "../rules/stateLines.js";
import {getDefaultState, StateSelector} from "./StateSelector.js";
import {FilingStatusControl} from "./FilingStatusControl.js";

export interface StudentSectionProps {
    studentNumber: number
    hidden: boolean
    stayWithinVitaScope: boolean
    taxYear: FederalTaxYear
    llcRules?: LlcRules
    expensesCap: number
    onNameChange: (name: string) => void
    nameInputRef?: (input: HTMLInputElement | null) => void
    onExpenseCostsChange: (expenseCosts: StudentExpenseCost[]) => void
    onErrorResultChange: (errorResult: StudentSectionErrorResult | undefined) => void
    onRemove?: () => void
    t: Translator
}

export interface StudentSectionErrorResult {
    messageKey: MessageKey
    vars: TranslationVars
}

function getEffectiveStudentName(
    name: string | undefined,
    studentNumber: number,
    t: Translator,
): string {
    const trimmed = name?.trim();
    return trimmed ? trimmed : t("studentSectionTitle", {number: studentNumber});
}

interface ComputeStudentExpenseCostsProps {
    stayWithinVitaScope: boolean
    aotcEligible: boolean
    taxYear: FederalTaxYear
    llcRules?: LlcRules
    expensesCap: number
    filingStatus: FilingStatus
    stateTaxRules: StateTaxRules
    baseFederalGrossIncome: GrossIncome
    baseStateGrossIncome: GrossIncome
    minAotcExpenses: number
    maxAdditionalAotcScholarships: number
    minLlcExpenses: number
    maxAdditionalLlcScholarships: number
}

type AotcExpenseCost = Extract<StudentExpenseCost, { aotcQualifiedExpenses: number }>;
type LlcExpenseCost = Extract<StudentExpenseCost, { llcQualifiedExpenses: number }>;

function computeStudentExpenseCosts({
                                        stayWithinVitaScope,
                                        aotcEligible,
                                        taxYear,
                                        llcRules,
                                        expensesCap,
                                        filingStatus,
                                        stateTaxRules,
                                        baseFederalGrossIncome,
                                        baseStateGrossIncome,
                                        minAotcExpenses,
                                        maxAdditionalAotcScholarships,
                                        minLlcExpenses,
                                        maxAdditionalLlcScholarships,
                                    }: ComputeStudentExpenseCostsProps): StudentExpenseCost[] {
    const taxRules = FederalRules[taxYear]?.[filingStatus];
    if (!taxRules) {
        return [{
            aotcQualifiedExpenses: 0,
            federalCost: 0,
            stateCost: 0,
            outOfScopeForVITA: false,
        }];
    }

    const maxShiftableAotcExpenses = Math.max(0, expensesCap - minAotcExpenses);
    const maxAdditionalAotcExpenseShift = aotcEligible
        ? Math.min(maxAdditionalAotcScholarships, maxShiftableAotcExpenses)
        : -1;
    const maxAdditionalLlcExpenseShift = llcRules
        ? maxAdditionalLlcScholarships
        : 0;
    const maxAdditionalScholarshipShift = Math.max(
        maxAdditionalAotcExpenseShift,
        maxAdditionalLlcExpenseShift,
    );
    const aotcExpenseCosts: AotcExpenseCost[] = [];
    const llcExpenseCosts: LlcExpenseCost[] = [];
    let includedOutOfScopeAotcPoint = false;
    let includedOutOfScopeLlcPoint = false;
    for (let i = 0; i <= maxAdditionalScholarshipShift; i++) {
        const federalGrossIncome = {
            ...baseFederalGrossIncome,
            agi: baseFederalGrossIncome.agi + i,
            taxableScholarships: (baseFederalGrossIncome.taxableScholarships ?? 0) + i,
        };
        const federalOutcome = calculateTaxes(taxRules, federalGrossIncome);
        let taxCost: TaxError | {
            federalCost: number
            stateCost: number
            outOfScopeForVITA: boolean
        };
        if ("errorCode" in federalOutcome) {
            taxCost = federalOutcome;
        } else {
            const stateGrossIncome = {
                ...baseStateGrossIncome,
                federalAgi: federalGrossIncome.agi,
                agi: baseStateGrossIncome.agi + i,
                taxableScholarships: (baseStateGrossIncome.taxableScholarships ?? 0) + i,
            };
            const stateOutcome = calculateTaxes(stateTaxRules, stateGrossIncome);
            if ("errorCode" in stateOutcome) {
                taxCost = stateOutcome;
            } else {
                taxCost = {
                    federalCost: federalOutcome.tax,
                    stateCost: stateOutcome.tax,
                    outOfScopeForVITA: federalOutcome.outOfScopeForVITA || stateOutcome.outOfScopeForVITA,
                };
            }
        }

        if (i <= maxAdditionalAotcExpenseShift) {
            const aotcPointOutOfScopeForVITA =
                !("errorCode" in taxCost) && taxCost.outOfScopeForVITA;
            if (!stayWithinVitaScope || !aotcPointOutOfScopeForVITA || !includedOutOfScopeAotcPoint) {
                aotcExpenseCosts.push({
                    aotcQualifiedExpenses: minAotcExpenses + i,
                    ...taxCost,
                });
                if (stayWithinVitaScope && aotcPointOutOfScopeForVITA) {
                    includedOutOfScopeAotcPoint = true;
                }
            }
        }

        if (
            !llcRules ||
            i > maxAdditionalLlcExpenseShift
        ) {
            continue;
        }
        const llcPointOutOfScopeForVITA =
            !("errorCode" in taxCost) && taxCost.outOfScopeForVITA;
        if (stayWithinVitaScope && llcPointOutOfScopeForVITA) {
            if (includedOutOfScopeLlcPoint) {
                continue;
            }
            includedOutOfScopeLlcPoint = true;
        }

        llcExpenseCosts.push({
            llcQualifiedExpenses: minLlcExpenses + i,
            ...taxCost,
        });
    }

    return [...aotcExpenseCosts, ...llcExpenseCosts];
}

export function StudentSection({
                                   studentNumber,
                                   hidden,
                                   stayWithinVitaScope,
                                   taxYear,
                                   llcRules,
                                   expensesCap,
                                   onNameChange,
                                   nameInputRef,
                                   onExpenseCostsChange,
                                   onErrorResultChange,
                                   onRemove,
                                   t,
                               }: StudentSectionProps) {
    const federalLineRevision = getFederalLineRevision(taxYear)

    const headingId = useId();
    const nameInputId = useId();
    const [rawName, setRawName] = useState("");
    const filingStatusSelectId = useId();
    const [filingStatus, setFilingStatus] = useState<FilingStatus>("single");
    const [isBlind, setIsBlind] = useState(false);
    const [spouseItemizesDeductions, setSpouseItemizesDeductions] = useState(false);
    const [subjectToKiddieTax, setSubjectToKiddieTax] = useState<boolean>(false);
    const parentFilingStatusSelectId = useId();
    const [parentFilingStatus, setParentFilingStatus] = useState<FilingStatus>("mfj");
    const parentTaxableIncomeId = useId();
    const [parentTaxableIncome, setParentTaxableIncome] = useState<number | undefined>(undefined);
    const parentLtcgId = useId();
    const [parentLtcg, setParentLtcg] = useState<number | undefined>(undefined);
    const directlyConnectedItemizedDeductionsId = useId();
    const [directlyConnectedItemizedDeductions, setDirectlyConnectedItemizedDeductions] = useState<number | undefined>(undefined);
    const agiId = useId();
    const [agi, setAgi] = useState<number | undefined>(undefined);
    const earnedIncomeId = useId();
    const [earnedIncome, setEarnedIncome] = useState<number | undefined>(undefined);
    const ltcgId = useId();
    const [ltcg, setLtcg] = useState<number | undefined>(undefined);
    const minTaxableScholarshipsId = useId();
    const [minTaxableScholarships, setMinTaxableScholarships] = useState<number | undefined>(undefined);
    const [eligibleForAotc, setEligibleForAotc] = useState(true);
    const minAotcExpensesId = useId();
    const [minAotcExpenses, setMinAotcExpenses] = useState<number | undefined>(undefined);
    const maxAdditionalAotcScholarshipsId = useId();
    const [maxAdditionalAotcScholarships, setMaxAdditionalAotcScholarships] = useState<number | undefined>(undefined);
    const minLlcExpensesId = useId();
    const [minLlcExpenses, setMinLlcExpenses] = useState<number | undefined>(undefined);
    const maxAdditionalLlcScholarshipsId = useId();
    const [maxAdditionalLlcScholarships, setMaxAdditionalLlcScholarships] = useState<number | undefined>(undefined);
    const cashGiftsToPublicCharitiesId = useId();
    const [cashGiftsToPublicCharities, setCashGiftsToPublicCharities] = useState<number | undefined>(undefined);
    const otherCharitableContributionsId = useId();
    const [otherCharitableContributions, setOtherCharitableContributions] = useState<number | undefined>(undefined);
    const medicalExpensesId = useId();
    const [medicalExpenses, setMedicalExpenses] = useState<number | undefined>(undefined);
    const saltId = useId();
    const [salt, setSalt] = useState<number | undefined>(undefined);
    const otherItemizedExpensesId = useId();
    const [otherItemizedExpenses, setOtherItemizedExpenses] = useState<number | undefined>(undefined);
    const stateOfResidenceId = useId();
    const [stateOfResidence, setStateOfResidence] = useState<State>(getDefaultState(taxYear));
    const stateFilingStatusSelectId = useId();
    const [stateFilingStatus, setStateFilingStatus] = useState<FilingStatus>("single");
    const stateTaxRules = StateRules[taxYear]?.[stateOfResidence]?.[stateFilingStatus] ?? TAX_RULE_NO_TAX[stateFilingStatus];
    const stateLineRevision = getStateLineRevision(taxYear, stateOfResidence);
    const stateAgiAdditionsId = useId();
    const [stateAgiAdditions, setStateAgiAdditions] = useState<number | undefined>(undefined);
    const stateAgiSubtractionsId = useId();
    const [stateAgiSubtractions, setStateAgiSubtractions] = useState<number | undefined>(undefined);
    const stateMedicalExpenseAdditionsId = useId();
    const [stateMedicalExpenseAdditions, setStateMedicalExpenseAdditions] = useState<number | undefined>(undefined);
    const stateMiscellaneousExpenseAdditionsId = useId();
    const [stateMiscellaneousExpenseAdditions, setStateMiscellaneousExpenseAdditions] = useState<number | undefined>(undefined);
    const stateSaltSubtractionsId = useId();
    const [stateSaltSubtractions, setStateSaltSubtractions] = useState<number | undefined>(undefined);
    const stateOtherItemizedExpenseAdditionsId = useId();
    const [stateOtherItemizedExpenseAdditions, setStateOtherItemizedExpenseAdditions] = useState<number | undefined>(undefined);
    const stateOtherItemizedExpenseSubtractionsId = useId();
    const [stateOtherItemizedExpenseSubtractions, setStateOtherItemizedExpenseSubtractions] = useState<number | undefined>(undefined);
    const stateParentFilingStatusSelectId = useId();
    const [stateParentFilingStatus, setStateParentFilingStatus] = useState<FilingStatus>("mfj");
    const stateParentTaxableIncomeId = useId();
    const [stateParentTaxableIncome, setStateParentTaxableIncome] = useState<number | undefined>(undefined);
    const lastEmittedErrorResultRef = useRef<StudentSectionErrorResult | undefined>(undefined);

    useEffect(() => {
        onNameChange(getEffectiveStudentName(rawName, studentNumber, t));
    }, [onNameChange, rawName, studentNumber, t]);

    useEffect(() => {
        const nextErrorResult: StudentSectionErrorResult | undefined = StateRules[taxYear]?.[stateOfResidence]
            ? undefined
            : {messageKey: "studentTaxRulesUnavailable", vars: {}};
        if (lastEmittedErrorResultRef.current?.messageKey !== nextErrorResult?.messageKey) {
            lastEmittedErrorResultRef.current = nextErrorResult;
            onErrorResultChange(nextErrorResult);
        }
    }, [onErrorResultChange, stateOfResidence, taxYear]);

    const lastEmittedCostsRef = useRef<StudentExpenseCost[]>([]);

    useEffect(() => {
        if (hidden) {
            return;
        }

        const nextPoints = (() => {
            if (agi === undefined) {
                return [];
            }
            const parent = subjectToKiddieTax ? {
                income: {
                    taxableIncome: parentTaxableIncome ?? 0,
                    ltcg: parentLtcg ?? 0,
                },
                rules: FederalRules[taxYear as FederalTaxYear]?.[parentFilingStatus],
            } : undefined;
            const stateParent = subjectToKiddieTax && stateTaxRules.kiddieTax ? {
                income: {
                    taxableIncome: stateParentTaxableIncome ?? 0,
                    ltcg: parentLtcg ?? 0,
                },
                rules: StateRules[taxYear]?.[stateOfResidence]?.[stateParentFilingStatus]!,
            } : undefined;
            const baseFederalGrossIncome = {
                claimedAsDependent: true,
                agi: agi,
                ltcg: ltcg,
                earnedIncome: earnedIncome,
                cashGiftsToPublicCharities: cashGiftsToPublicCharities,
                otherCharitableContributions: otherCharitableContributions,
                mustItemize: filingStatus === "mfs" && spouseItemizesDeductions,
                medicalExpenses: medicalExpenses,
                salt: salt,
                otherItemizedExpenses: otherItemizedExpenses,
                taxableScholarships: minTaxableScholarships ?? 0,
                blindCount: (isBlind ? 1 : 0) as 0 | 1,
                parent: parent,
                directlyConnectedItemizedDeductions: directlyConnectedItemizedDeductions,
            }
            const baseStateGrossIncome = {
                ...baseFederalGrossIncome,
                medicalExpenses: (medicalExpenses ?? 0) +
                    (stateTaxRules.ui.medicalExpenseAddition ?
                        (stateMedicalExpenseAdditions ?? 0) : 0),
                miscellaneousExpenses: stateTaxRules.ui.miscellaneousExpenseAdditions ?
                    stateMiscellaneousExpenseAdditions ?? 0 : 0,
                salt: stateTaxRules.ui.saltSubtractions
                    ? Math.max(0, (baseFederalGrossIncome.salt ?? 0) - (stateSaltSubtractions ?? 0))
                    : baseFederalGrossIncome.salt,
                otherItemizedExpenses: Math.max(
                    0,
                    (baseFederalGrossIncome.otherItemizedExpenses ?? 0) +
                    (stateTaxRules.ui.otherItemizedExpenseAdditions ? stateOtherItemizedExpenseAdditions ?? 0 : 0) -
                    (stateTaxRules.ui.otherItemizedExpenseSubtractions ? stateOtherItemizedExpenseSubtractions ?? 0 : 0),
                ),
                federalAgi: baseFederalGrossIncome.agi,
                agi: baseFederalGrossIncome.agi + (stateAgiAdditions ?? 0) - (stateAgiSubtractions ?? 0),
                parent: stateParent,
            };
            return computeStudentExpenseCosts({
                stayWithinVitaScope,
                aotcEligible: eligibleForAotc,
                taxYear,
                llcRules,
                expensesCap,
                filingStatus,
                stateTaxRules,
                baseFederalGrossIncome,
                baseStateGrossIncome,
                minAotcExpenses: eligibleForAotc ? minAotcExpenses ?? 0 : 0,
                maxAdditionalAotcScholarships: eligibleForAotc ? maxAdditionalAotcScholarships ?? 0 : 0,
                minLlcExpenses: minLlcExpenses ?? 0,
                maxAdditionalLlcScholarships: maxAdditionalLlcScholarships ?? 0,
            });
        })();

        if (!areStudentExpenseCostsEqual(lastEmittedCostsRef.current, nextPoints)) {
            lastEmittedCostsRef.current = nextPoints;
            onExpenseCostsChange(nextPoints);
        }
    }, [
        hidden,
        stayWithinVitaScope,
        taxYear,
        llcRules,
        expensesCap,
        filingStatus,
        isBlind,
        spouseItemizesDeductions,
        subjectToKiddieTax,
        parentFilingStatus,
        parentTaxableIncome,
        parentLtcg,
        stateParentTaxableIncome,
        directlyConnectedItemizedDeductions,
        agi,
        earnedIncome,
        ltcg,
        minTaxableScholarships,
        eligibleForAotc,
        minAotcExpenses,
        maxAdditionalAotcScholarships,
        minLlcExpenses,
        maxAdditionalLlcScholarships,
        cashGiftsToPublicCharities,
        otherCharitableContributions,
        medicalExpenses,
        salt,
        otherItemizedExpenses,
        stateTaxRules,
        stateOfResidence,
        stateAgiAdditions,
        stateAgiSubtractions,
        stateMedicalExpenseAdditions,
        stateMiscellaneousExpenseAdditions,
        stateSaltSubtractions,
        stateOtherItemizedExpenseAdditions,
        stateOtherItemizedExpenseSubtractions,
        stateParentFilingStatus,
        onExpenseCostsChange,
    ]);

    return wrapNodes(
        "section",
        {
            key: `student-${studentNumber}`,
            "aria-labelledby": headingId,
            hidden,
        },
        (): ReactNode[] => [
            <h2 key="heading" id={headingId}>
                <center>{t("studentSectionTitle", {number: studentNumber})}</center>
            </h2>,
            onRemove && (
                <button key="remove-student" type="button" onClick={onRemove}>
                    {t("removeStudentLabel")}
                </button>
            ),
            <div key="name-field">
                <label htmlFor={nameInputId}>{t("studentNameLabel")}</label>{" "}
                <input
                    id={nameInputId}
                    ref={nameInputRef}
                    type="text"
                    value={rawName}
                    onChange={(e) => setRawName(e.target.value)}
                />
            </div>,
            <div key="filing-status">
                <FilingStatusControl
                    id={filingStatusSelectId}
                    labelKey="filingStatusLabel"
                    value={filingStatus}
                    onChange={setFilingStatus}
                    isDependent
                    t={t}
                />
            </div>,
            <div key="spouse-itemizes" hidden={filingStatus !== "mfs"}>
                <label>
                    <input
                        type="checkbox"
                        checked={spouseItemizesDeductions}
                        onChange={(e) => setSpouseItemizesDeductions(e.target.checked)}
                    />
                    {t("spouseItemizesDeductionsLabel")}
                </label>
            </div>,
            <div key="blind">
                <label>
                    <input
                        type="checkbox"
                        checked={isBlind}
                        onChange={(e) => setIsBlind(e.target.checked)}
                    />
                    {t("blindLabel")}
                </label>
            </div>,
            <SubjectToKiddieTax
                key="subject-to-kiddie-tax"
                t={t}
                filingStatus={filingStatus}
                onChange={setSubjectToKiddieTax}
            />,
            <div key="parent-filing-status" hidden={!subjectToKiddieTax || stayWithinVitaScope}>
                <FilingStatusControl
                    id={parentFilingStatusSelectId}
                    labelKey="studentParentFilingStatusLabel"
                    value={parentFilingStatus}
                    onChange={setParentFilingStatus}
                    t={t}
                />
                {" "}
                <HelpTooltip
                    t={t}
                    lineRefs={federalLineRevision.parentFilingStatus}
                />
            </div>,
            <div key="parent-ti" hidden={!subjectToKiddieTax || stayWithinVitaScope}>
                <label htmlFor={parentTaxableIncomeId}>{t("studentParentTaxableIncomeLabel")}</label>
                <span className="required-indicator" aria-hidden="true">*</span>
                {" "}
                <IntegerInput
                    id={parentTaxableIncomeId}
                    value={parentTaxableIncome}
                    onValueChange={setParentTaxableIncome}
                    t={t}
                    validator={valueRequired}
                />
                {" "}
                <HelpTooltip
                    t={t}
                    lineRefs={federalLineRevision.parentTaxableIncome}
                />
            </div>,
            <div key="parent-ltcg" hidden={!subjectToKiddieTax || stayWithinVitaScope}>
                <label htmlFor={parentLtcgId}>{t("studentParentLtcgLabel")}</label>
                {" "}
                <IntegerInput
                    id={parentLtcgId}
                    value={parentLtcg}
                    allowNegative={true}
                    onValueChange={setParentLtcg}
                    t={t}
                />
                {" "}
                <HelpTooltip
                    t={t}
                    lineRefs={federalLineRevision.ltcg}
                />
            </div>,
            <div key="directly-connected-deductions" hidden={!subjectToKiddieTax || stayWithinVitaScope}>
                <label
                    htmlFor={directlyConnectedItemizedDeductionsId}>{t("studentDirectlyConnectedItemizedDeductionsLabel")}</label>
                {" "}
                <IntegerInput
                    id={directlyConnectedItemizedDeductionsId}
                    value={directlyConnectedItemizedDeductions}
                    onValueChange={setDirectlyConnectedItemizedDeductions}
                    t={t}
                />
                {" "}
                <HelpTooltip
                    t={t}
                    textKey="studentDirectlyConnectedItemizedDeductionsTooltip"
                />
            </div>,
            <div key="agi">
                <label htmlFor={agiId}>{t("agiLabel")}</label>
                <span className="required-indicator" aria-hidden="true">*</span>
                {" "}
                <IntegerInput
                    id={agiId}
                    value={agi}
                    onValueChange={setAgi}
                    t={t}
                    validator={valueRequired}
                />
                {" "}
                <HelpTooltip
                    t={t}
                    lineRefs={federalLineRevision.agi}
                />
            </div>,
            <div key="earned-income">
                <label htmlFor={earnedIncomeId}>{t("earnedIncomeLabel")}</label>
                {" "}
                <IntegerInput
                    id={earnedIncomeId}
                    value={earnedIncome}
                    onValueChange={setEarnedIncome}
                    t={t}
                />
                {" "}
                <HelpTooltip
                    t={t}
                    textKey="earnedIncomeTooltip"
                />
            </div>,
            <div key="ltcg">
                <label htmlFor={ltcgId}>{t("ltcgLabel")}</label>
                {" "}
                <IntegerInput
                    id={ltcgId}
                    value={ltcg}
                    allowNegative={true}
                    onValueChange={setLtcg}
                    t={t}
                />
                {" "}
                <HelpTooltip
                    t={t}
                    lineRefs={federalLineRevision.ltcg}
                />
            </div>,
            <div key="taxable-scholarships">
                <label htmlFor={minTaxableScholarshipsId}>{t("studentMinimumTaxableScholarshipsLabel")}</label>
                {" "}
                <IntegerInput
                    id={minTaxableScholarshipsId}
                    value={minTaxableScholarships}
                    onValueChange={setMinTaxableScholarships}
                    t={t}
                />
                {" "}
                <HelpTooltip t={t} textKey="studentMinimumTaxableScholarshipsTooltip"/>
            </div>,
            <div key="eligible-for-aotc">
                <label>
                    <input
                        type="checkbox"
                        checked={eligibleForAotc}
                        onChange={(e) => setEligibleForAotc(e.target.checked)}
                    />
                    {t("studentEligibleForAotcLabel")}
                </label>
            </div>,
            <div key="aotc-expenses" hidden={!eligibleForAotc}>
                <label htmlFor={minAotcExpensesId}>{t("studentMinimumAotcExpensesLabel")}</label>
                {" "}
                <IntegerInput
                    id={minAotcExpensesId}
                    value={minAotcExpenses}
                    onValueChange={setMinAotcExpenses}
                    t={t}
                />
                {" "}
                <HelpTooltip t={t} textKey="studentMinimumAotcExpensesTooltip"/>
            </div>,
            <div key="additional-aotc" hidden={!eligibleForAotc}>
                <label htmlFor={maxAdditionalAotcScholarshipsId}>{t("studentOptionalAotcExpensesLabel")}</label>
                {" "}
                <IntegerInput
                    id={maxAdditionalAotcScholarshipsId}
                    value={maxAdditionalAotcScholarships}
                    onValueChange={setMaxAdditionalAotcScholarships}
                    t={t}
                />
                {" "}
                <HelpTooltip t={t} textKey="studentOptionalAotcExpensesTooltip"/>
            </div>,
            <div key="llc-expenses">
                <label htmlFor={minLlcExpensesId}>{t("studentMinimumLlcExpensesLabel")}</label>
                {" "}
                <IntegerInput
                    id={minLlcExpensesId}
                    value={minLlcExpenses}
                    onValueChange={setMinLlcExpenses}
                    t={t}
                    validator={(value) =>
                        eligibleForAotc && value !== undefined && value > (minAotcExpenses ?? 0)
                            ? "studentLlcExpenseExceedsAotc"
                            : undefined
                    }
                />
                {" "}
                <HelpTooltip t={t} textKey="studentMinimumLlcExpensesTooltip"/>
            </div>,
            <div key="additional-llc">
                <label htmlFor={maxAdditionalLlcScholarshipsId}>{t("studentOptionalLlcExpensesLabel")}</label>
                {" "}
                <IntegerInput
                    id={maxAdditionalLlcScholarshipsId}
                    value={maxAdditionalLlcScholarships}
                    onValueChange={setMaxAdditionalLlcScholarships}
                    t={t}
                    validator={(value) =>
                        eligibleForAotc && value !== undefined && value > (maxAdditionalAotcScholarships ?? 0)
                            ? "studentLlcExpenseExceedsAotc"
                            : undefined
                    }
                />
                {" "}
                <HelpTooltip t={t} textKey="studentOptionalLlcExpensesTooltip"/>
            </div>,
            <div key="cash-public-charities">
                <label htmlFor={cashGiftsToPublicCharitiesId}>{t("cashGiftsToPublicCharitiesLabel")}</label>
                {" "}
                <IntegerInput
                    id={cashGiftsToPublicCharitiesId}
                    value={cashGiftsToPublicCharities}
                    onValueChange={setCashGiftsToPublicCharities}
                    t={t}
                />
            </div>,
            <div key="other-charitable-contributions">
                <label htmlFor={otherCharitableContributionsId}>{t("otherCharitableContributionsLabel")}</label>
                {" "}
                <IntegerInput
                    id={otherCharitableContributionsId}
                    value={otherCharitableContributions}
                    onValueChange={setOtherCharitableContributions}
                    t={t}
                />
            </div>,
            <div key="medical-expenses">
                <label htmlFor={medicalExpensesId}>{t("medicalExpensesLabel")}</label>
                {" "}
                <IntegerInput
                    id={medicalExpensesId}
                    value={medicalExpenses}
                    onValueChange={setMedicalExpenses}
                    t={t}
                />
                {" "}
                <HelpTooltip
                    t={t}
                    lineRefs={federalLineRevision.medicalExpenses}
                />
            </div>,
            <div key="salt">
                <label htmlFor={saltId}>{t("saltLabel")}</label>
                {" "}
                <IntegerInput
                    id={saltId}
                    value={salt}
                    onValueChange={setSalt}
                    t={t}
                />
                {" "}
                <HelpTooltip
                    t={t}
                    lineRefs={federalLineRevision.salt}
                />
            </div>,
            <div key="other-itemized-expenses">
                <label htmlFor={otherItemizedExpensesId}>{t("otherItemizedExpensesLabel")}</label>
                {" "}
                <IntegerInput
                    id={otherItemizedExpensesId}
                    value={otherItemizedExpenses}
                    onValueChange={setOtherItemizedExpenses}
                    t={t}
                />
                {" "}
                <HelpTooltip
                    t={t}
                    lineRefs={federalLineRevision.otherItemizedExpenses}
                />
            </div>,
            <div key="stateOfResidence">
                <label htmlFor={stateOfResidenceId}>{t("stateOfResidenceLabel")}</label>
                {" "}
                <StateSelector
                    id={stateOfResidenceId}
                    taxYear={taxYear}
                    value={stateOfResidence}
                    onValueChange={setStateOfResidence}
                    t={t}
                />
            </div>,
            <div
                key="state-filing-status"
                hidden={stateTaxRules.ui.noTax === true}
            >
                <FilingStatusControl
                    id={stateFilingStatusSelectId}
                    labelKey="stateFilingStatusLabel"
                    federalValue={filingStatus}
                    onChange={setStateFilingStatus}
                    isDependent
                    t={t}
                />
            </div>,
            <div
                key="state-parent-filing-status"
                hidden={!stateTaxRules.kiddieTax || !subjectToKiddieTax || stayWithinVitaScope}
            >
                <FilingStatusControl
                    id={stateParentFilingStatusSelectId}
                    labelKey="stateParentFilingStatusLabel"
                    federalValue={parentFilingStatus}
                    onChange={setStateParentFilingStatus}
                    t={t}
                />
            </div>,
            <div
                key="state-parent-ti"
                hidden={!stateTaxRules.kiddieTax || !subjectToKiddieTax || stayWithinVitaScope}
            >
                <label htmlFor={stateParentTaxableIncomeId}>{t("stateParentTaxableIncomeLabel")}</label>
                <span className="required-indicator" aria-hidden="true">*</span>
                {" "}
                <IntegerInput
                    id={stateParentTaxableIncomeId}
                    value={stateParentTaxableIncome}
                    onValueChange={setStateParentTaxableIncome}
                    t={t}
                    validator={valueRequired}
                />
                {" "}
                <HelpTooltip t={t} lineRefs={stateLineRevision.parentTaxableIncome}/>
            </div>,
            <div hidden={stateTaxRules.ui.noTax === true}>
                <label htmlFor={stateAgiAdditionsId}>{t("stateAgiAdditionsLabel")}</label>
                {" "}
                <IntegerInput
                    id={stateAgiAdditionsId}
                    value={stateAgiAdditions}
                    onValueChange={setStateAgiAdditions}
                    t={t}
                />
                {" "}
                <HelpTooltip t={t} lineRefs={stateLineRevision.agiAdditions}/>
            </div>,
            <div hidden={stateTaxRules.ui.noTax === true}>
                <label htmlFor={stateAgiSubtractionsId}>{t("stateAgiSubtractionsLabel")}</label>
                {" "}
                <IntegerInput
                    id={stateAgiSubtractionsId}
                    value={stateAgiSubtractions}
                    onValueChange={setStateAgiSubtractions}
                    t={t}
                />
                {" "}
                <HelpTooltip t={t} lineRefs={stateLineRevision.agiSubtractions}/>
            </div>,
            <div hidden={!stateTaxRules.ui.medicalExpenseAddition}>
                <label htmlFor={stateMedicalExpenseAdditionsId}>{t("stateMedicalExpenseAdditionsLabel")}</label>
                {" "}
                <IntegerInput
                    id={stateMedicalExpenseAdditionsId}
                    value={stateMedicalExpenseAdditions}
                    onValueChange={setStateMedicalExpenseAdditions}
                    t={t}
                />
                {" "}
                <HelpTooltip t={t} lineRefs={stateLineRevision.medicalExpenseAdditions}/>
            </div>,
            <div hidden={!stateTaxRules.ui.miscellaneousExpenseAdditions}>
                <label htmlFor={stateMiscellaneousExpenseAdditionsId}>{t("stateMiscellaneousExpensesLabel")}</label>
                {" "}
                <IntegerInput
                    id={stateMiscellaneousExpenseAdditionsId}
                    value={stateMiscellaneousExpenseAdditions}
                    onValueChange={setStateMiscellaneousExpenseAdditions}
                    t={t}
                />
                {" "}
                <HelpTooltip t={t} lineRefs={stateLineRevision.miscellaneousExpenseAdditions}/>
            </div>,
            <div hidden={!stateTaxRules.ui.saltSubtractions}>
                <label htmlFor={stateSaltSubtractionsId}>{t("stateSaltSubtractionsLabel")}</label>
                {" "}
                <IntegerInput
                    id={stateSaltSubtractionsId}
                    value={stateSaltSubtractions}
                    onValueChange={setStateSaltSubtractions}
                    t={t}
                />
                {" "}
                <HelpTooltip t={t} lineRefs={stateLineRevision.saltSubtractions}/>
            </div>,
            <div hidden={!stateTaxRules.ui.otherItemizedExpenseAdditions}>
                <label
                    htmlFor={stateOtherItemizedExpenseAdditionsId}>{t("stateOtherItemizedExpenseAdditionsLabel")}</label>
                {" "}
                <IntegerInput
                    id={stateOtherItemizedExpenseAdditionsId}
                    value={stateOtherItemizedExpenseAdditions}
                    onValueChange={setStateOtherItemizedExpenseAdditions}
                    t={t}
                />
                {" "}
                <HelpTooltip t={t} lineRefs={stateLineRevision.otherItemizedExpenseAdditions}/>
            </div>,
            <div hidden={!stateTaxRules.ui.otherItemizedExpenseSubtractions}>
                <label
                    htmlFor={stateOtherItemizedExpenseSubtractionsId}>{t("stateOtherItemizedExpenseSubtractionsLabel")}</label>
                {" "}
                <IntegerInput
                    id={stateOtherItemizedExpenseSubtractionsId}
                    value={stateOtherItemizedExpenseSubtractions}
                    onValueChange={setStateOtherItemizedExpenseSubtractions}
                    t={t}
                />
                {" "}
                <HelpTooltip t={t} lineRefs={stateLineRevision.otherItemizedExpenseSubtractions}/>
            </div>,
        ],
    );
}
