import {
    lazy,
    ReactNode,
    Suspense,
    useCallback,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {getTranslator, Translator} from "./i18n.js";
import {HelpTooltip} from "./HelpTooltip.js";
import {FederalRules, FederalTaxYear, FilingStatus} from "../rules/federal.js";
import {wrapNodes} from "./wrapNodes.js";
import {SubjectToKiddieTax} from "./SubjectToKiddieTax.js";
import {getFederalLineRevision} from "../rules/federalLines.js";
import {IntegerInput, valueRequired} from "./IntegerInput.js";
import {calculateAotc} from "../calc/calculateAotc.js";
import {StudentSection, type StudentSectionErrorResult} from "./StudentSection.js";
import type {
    OptimizedEducationInput,
    StudentExpenseCost,
    StudentExpenseCosts,
} from "../calc/optimizeEducation.js";
import {ErrorResult} from "./ErrorResult.js";
import {FilingStatusControl} from "./FilingStatusControl.js";

const AotcResult = lazy(() =>
    import("./AotcResult.js").then(({AotcResult}) => ({default: AotcResult})),
);

const MAX_STUDENTS = 5;

function haveStudentExpenseCosts(
    expenseCosts: readonly (readonly StudentExpenseCost[])[],
): expenseCosts is readonly StudentExpenseCosts[] {
    return expenseCosts.length > 0 && expenseCosts.every((costs) => costs.length > 0);
}

export interface AotcDependentCalculatorProps {
    t?: Translator
    now?: Date
}

export function AotcDependentCalculator({
                                            t = getTranslator(),
                                            now = new Date(),
                                        }: AotcDependentCalculatorProps) {
    const [stayWithinVitaScope, setStayWithinVitaScope] = useState<boolean>(false);

    const federalTaxYears = Object.keys(FederalRules)
        .map((k) => Number(k))
        .filter((y) => Number.isInteger(y))
        .sort((a, b) => a - b); // oldest first
    const defaultTaxYear = (() => {
        const year = now.getFullYear();
        const month = now.getMonth(); // 0-indexed: September = 8, October = 9
        const day = now.getDate();

        const onOrBeforeOct15 = month < 9 || (month === 9 && day <= 15);
        const candidate = onOrBeforeOct15 ? year - 1 : year;

        if (federalTaxYears.includes(candidate)) {
            return candidate;
        }
        return federalTaxYears[federalTaxYears.length - 1];
    })();
    const taxYearSelectId = useId();
    const [taxYear, setTaxYear] = useState<number>(defaultTaxYear);
    const federalLineRevision = getFederalLineRevision(taxYear as FederalTaxYear)

    const claimantHeadingId = useId();
    const claimantFilingStatusSelectId = useId();
    const [claimantFilingStatus, setClaimantFilingStatus] = useState<FilingStatus>("mfj");
    const [claimantRefundableIneligible, setClaimantRefundableIneligible] = useState<boolean>(false);
    const claimantAgiId = useId();
    const [claimantAgi, setClaimantAgi] = useState<number | undefined>(undefined);
    const claimantTaxBeforeNonrefundableCreditsId = useId();
    const [claimantTaxBeforeNonrefundableCredits, setClaimantTaxBeforeNonrefundableCredits] = useState<number | undefined>(undefined);
    const claimantNonrefundableCreditsId = useId();
    const [claimantNonrefundableCredits, setClaimantNonrefundableCredits] = useState<number | undefined>(undefined);
    const [optimalEducationInput, setOptimalEducationInput] = useState<OptimizedEducationInput>({
        agi: 0,
        students: [],
    })

    const [visibleStudentCount, setVisibleStudentCount] = useState(1);
    const studentNameInputRefs = useRef<Array<HTMLInputElement | null>>([]);
    const addStudentButtonRef = useRef<HTMLButtonElement>(null);
    const pendingStudentFocusRef = useRef<"student-name" | "add-student" | null>(null);
    const [studentNames, setStudentNames] = useState<string[]>(() =>
        Array.from({length: MAX_STUDENTS}, () => ""),
    );
    type NameChangeHandler = (nextName: string) => void;
    const nameChangeHandlersRef = useRef<Map<number, NameChangeHandler>>(new Map());
    const getStudentNameChangeHandler = useCallback((index: number) => {
        let handler = nameChangeHandlersRef.current.get(index);
        if (!handler) {
            handler = (nextName: string) => {
                setStudentNames((prev) => {
                    if (prev[index] === nextName) {
                        return prev;
                    }
                    const next = [...prev];
                    next[index] = nextName;
                    return next;
                });
            };
            nameChangeHandlersRef.current.set(index, handler);
        }
        return handler;
    }, []);
    const [studentExpenseCosts, setStudentExpenseCosts] = useState<StudentExpenseCost[][]>(() =>
        Array.from({length: MAX_STUDENTS}, () => []),
    );
    const [studentErrorResults, setStudentErrorResults] = useState<
        Array<StudentSectionErrorResult | undefined>
    >(() => Array.from({length: MAX_STUDENTS}, () => undefined));
    type ErrorResultChangeHandler = (next: StudentSectionErrorResult | undefined) => void;
    const errorResultChangeHandlersRef = useRef<Map<number, ErrorResultChangeHandler>>(new Map());
    const getStudentErrorResultChangeHandler = useCallback((index: number) => {
        let handler = errorResultChangeHandlersRef.current.get(index);
        if (!handler) {
            handler = (next: StudentSectionErrorResult | undefined) => {
                setStudentErrorResults((previous) => {
                    const updated = [...previous];
                    updated[index] = next;
                    return updated;
                });
            };
            errorResultChangeHandlersRef.current.set(index, handler);
        }
        return handler;
    }, []);
    const setStudentExpenseCostsAt = useCallback(
        (index: number) => (nextExpenseCosts: StudentExpenseCost[]) => {
            setStudentExpenseCosts((prev) => {
                const next = [...prev];
                next[index] = nextExpenseCosts;
                return next;
            });
        },
        [],
    );
    const addStudent = useCallback(() => {
        pendingStudentFocusRef.current = "student-name";
        setVisibleStudentCount((previous) => Math.min(previous + 1, MAX_STUDENTS));
    }, []);
    const removeLastStudent = useCallback(() => {
        pendingStudentFocusRef.current = "add-student";
        setVisibleStudentCount((previous) => Math.max(previous - 1, 1));
    }, []);
    useLayoutEffect(() => {
        if (pendingStudentFocusRef.current === "student-name") {
            studentNameInputRefs.current[visibleStudentCount - 1]?.focus();
        } else if (pendingStudentFocusRef.current === "add-student") {
            addStudentButtonRef.current?.focus();
        }
        pendingStudentFocusRef.current = null;
    }, [visibleStudentCount]);

    return wrapNodes("main", {className: "aotc-dependent-calculator"}, () => {
        let ignoreRest = false;
        let suppressResults = false;
        const sections: ReactNode[] = [
            <header key="header">
                <h1>
                    <center>{t("title")}</center>
                </h1>
                <center>{t("subtitle")}</center>
            </header>,

            <div
                key="scope-exclusions"
                className="scope-exclusions"
                dangerouslySetInnerHTML={{__html: t("scopeExclusionsBlurb")}}
            />,

            <section key="calculator-settings" aria-label={t("calculatorSettingsSectionLabel")}>
                <div>
                    <label>
                        <input
                            type="checkbox"
                            checked={stayWithinVitaScope}
                            onChange={(e) => setStayWithinVitaScope(e.target.checked)}
                        />
                        {t("stayWithinVitaScopeLabel")}
                    </label>
                    {" "}
                    <HelpTooltip t={t} textKey="stayWithinVitaScopeTooltip"/>
                </div>

                <div>
                    <label htmlFor={taxYearSelectId}>{t("taxYearLabel")}</label>
                    {" "}
                    <select
                        id={taxYearSelectId}
                        value={taxYear}
                        onChange={(e) => setTaxYear(Number(e.target.value))}
                    >
                        {federalTaxYears.map((y) => (
                            <option key={y} value={y}>
                                {y}
                            </option>
                        ))}
                    </select>
                </div>
            </section>,

            <hr key="hr-claimant"/>,
        ];

        const claimantTaxRules = useMemo(
            () => FederalRules[taxYear as FederalTaxYear]?.[claimantFilingStatus],
            [taxYear, claimantFilingStatus],
        );

        sections.push(wrapNodes("section", {key: "claimant", "aria-labelledby": claimantHeadingId}, () => {
            const claimantSectionItems: ReactNode[] = [
                <h2 key="claimant-header" id={claimantHeadingId}>
                    <center>{t("claimantSectionTitle")}</center>
                </h2>,

                <div key="claimant-filing-status">
                    <FilingStatusControl
                        id={claimantFilingStatusSelectId}
                        labelKey="filingStatusLabel"
                        value={claimantFilingStatus}
                        onChange={setClaimantFilingStatus}
                        t={t}
                    />
                </div>,
            ];

            if (!claimantTaxRules?.aotc) {
                claimantSectionItems.push(
                    <div key="aotc-disallowed" role="status" className="aotc-disallowed-notice">
                        <span aria-hidden="true">⚠</span> {t("aotcDisallowedByFilingStatus")}
                    </div>,
                );
                ignoreRest = true;
            }

            claimantSectionItems.push(
                <SubjectToKiddieTax
                    key="claimant-refundable-ineligible"
                    t={t}
                    filingStatus={claimantFilingStatus}
                    defaultAgeBracket="24OrOlder"
                    requireFullTimeStudent
                    hidden={ignoreRest}
                    onChange={setClaimantRefundableIneligible}
                />,
                <div key="claimant-agi" hidden={ignoreRest}>
                    <label htmlFor={claimantAgiId}>{t("agiLabel")}</label>
                    <span className="required-indicator" aria-hidden="true">*</span>
                    {" "}
                    <IntegerInput
                        id={claimantAgiId}
                        value={claimantAgi}
                        onValueChange={setClaimantAgi}
                        t={t}
                        validator={valueRequired}
                    />
                    {" "}
                    <HelpTooltip
                        t={t}
                        lineRefs={federalLineRevision.agi}
                    />
                </div>,
                <div key="claimant-tax" hidden={ignoreRest}>
                    <label
                        htmlFor={claimantTaxBeforeNonrefundableCreditsId}>{t("taxBeforeNonrefundableCreditsLabel")}</label>
                    <span className="required-indicator" aria-hidden="true">*</span>
                    {" "}
                    <IntegerInput
                        id={claimantTaxBeforeNonrefundableCreditsId}
                        value={claimantTaxBeforeNonrefundableCredits}
                        onValueChange={setClaimantTaxBeforeNonrefundableCredits}
                        t={t}
                        validator={valueRequired}
                    />
                    {" "}
                    <HelpTooltip
                        t={t}
                        lineRefs={federalLineRevision.taxBeforeNonrefundableCredits}
                    />
                </div>,
                <div key="claimant-credits" hidden={ignoreRest}>
                    <label htmlFor={claimantNonrefundableCreditsId}>{t("nonrefundableCreditsLabel")}</label>
                    {" "}
                    <IntegerInput
                        id={claimantNonrefundableCreditsId}
                        value={claimantNonrefundableCredits}
                        onValueChange={setClaimantNonrefundableCredits}
                        t={t}
                    />
                    {" "}
                    <HelpTooltip
                        t={t}
                        lineRefs={federalLineRevision.nonrefundableCredits}
                    />
                </div>,
            );

            return claimantSectionItems;
        }));

        // Check if AOTC benefits claimant at all
        if (!ignoreRest) {
            const creditsBeforeAotc = claimantNonrefundableCredits ?? 0;
            const effectiveTbnc =
                claimantTaxBeforeNonrefundableCredits ?? creditsBeforeAotc + 1000;

            const aotcResult = calculateAotc(claimantTaxRules, {
                agi: claimantAgi ?? 0,
                refundableIneligible: claimantRefundableIneligible,
                students: [{aotcQualifiedExpenses: 100_000}],
            });

            if (
                aotcResult.refundableCredit === 0 &&
                (aotcResult.nonrefundableCredit === 0 ||
                    creditsBeforeAotc >= effectiveTbnc)
            ) {
                ignoreRest = true;
                sections.push(
                    <ErrorResult
                        key="results-no-claimant-benefit"
                        messageKey="noAotcBenefitSummary"
                        t={t}
                    />,
                );
            }
        }
        if (claimantAgi === undefined || claimantTaxBeforeNonrefundableCredits === undefined) {
            suppressResults = true
        }

        const activeStudentNames = studentNames.slice(0, visibleStudentCount);
        const activeStudentExpenseCosts = studentExpenseCosts.slice(0, visibleStudentCount);

        studentNames.forEach((student, index) => {
            const studentNumber = index + 1;
            const studentIsActive = index < visibleStudentCount;

            sections.push(
                <hr key={`hr-student-${studentNumber}`}
                    hidden={ignoreRest || !studentIsActive}/>,
                <StudentSection
                    key={`student-${studentNumber}`}
                    studentNumber={studentNumber}
                    hidden={ignoreRest || !studentIsActive}
                    stayWithinVitaScope={stayWithinVitaScope}
                    taxYear={taxYear as FederalTaxYear}
                    llcRules={claimantTaxRules.llc}
                    expensesCap={claimantTaxRules.aotc?.secondTierCap ?? 1}
                    onNameChange={getStudentNameChangeHandler(index)}
                    nameInputRef={(input) => {
                        studentNameInputRefs.current[index] = input;
                    }}
                    onExpenseCostsChange={setStudentExpenseCostsAt(index)}
                    onErrorResultChange={getStudentErrorResultChangeHandler(index)}
                    onRemove={index === visibleStudentCount - 1 && index > 0 ? removeLastStudent : undefined}
                    t={t}
                />,
            );

            const studentErrorResult = studentErrorResults[index];
            if (!ignoreRest && studentIsActive && studentErrorResult) {
                sections.push(
                    <ErrorResult
                        key="results-student-error"
                        messageKey={studentErrorResult.messageKey}
                        vars={studentErrorResult.vars}
                        t={t}
                    />,
                );
                ignoreRest = true;
            }
        });

        if (!ignoreRest && visibleStudentCount < MAX_STUDENTS) {
            sections.push(
                <button
                    key="add-student"
                    ref={addStudentButtonRef}
                    type="button"
                    onClick={addStudent}
                >
                    {t("addStudentLabel")}
                </button>,
            );
        }

        const nonEmptyStudentExpenseCosts = haveStudentExpenseCosts(activeStudentExpenseCosts)
            ? activeStudentExpenseCosts
            : undefined;
        if (!nonEmptyStudentExpenseCosts) {
            suppressResults = true;
        }

        if (!ignoreRest && !suppressResults) {
            sections.push(
                <hr key={"results"}/>,
                <Suspense fallback={null}>
                    <AotcResult
                        stayWithinVitaScope={stayWithinVitaScope}
                        claimantTaxRules={claimantTaxRules}
                        claimantRefundableIneligible={claimantRefundableIneligible}
                        claimantAgi={claimantAgi!}
                        claimantTaxBeforeNonrefundableCredits={claimantTaxBeforeNonrefundableCredits!}
                        claimantNonrefundableCredits={claimantNonrefundableCredits ?? 0}
                        studentNames={activeStudentNames}
                        studentExpenseCosts={nonEmptyStudentExpenseCosts!}
                        setOptimalEducationInput={setOptimalEducationInput}
                        t={t}
                    />
                </Suspense>,
            )
        }

        return sections;
    });
}
