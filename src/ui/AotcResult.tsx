import {useEffect, useId, useMemo, useRef} from "react";
import {type AotcInput, calculateAotc} from "../calc/calculateAotc.js";
import type {FederalTaxRules} from "../calc/calculateTaxes.js";
import {optimizeAotc, type StudentExpenseCosts} from "../calc/optimizeAotc.js";
import {formatWholeDollars} from "./formatWholeDollars.js";
import type {Translator} from "./i18n.js";
import {StudentCostChart, type StudentCostChartPoint} from "./StudentCostChart.js";

export type AotcResultProps = {
    stayWithinVitaScope: boolean;
    claimantTaxRules: FederalTaxRules;
    claimantRefundableIneligible: boolean;
    claimantAgi: number;
    claimantTaxBeforeNonrefundableCredits: number;
    claimantNonrefundableCredits: number;
    studentNames: readonly string[];
    studentExpenseCosts: readonly StudentExpenseCosts[];
    setOptimalAotcInputs: (nextInputs: AotcInput) => void;
    t: Translator;
};

type StudentBreakdownProps = {
    studentName: string;
    costChartPoints: readonly StudentCostChartPoint[];
    t: Translator;
};

function incrementalCostBreakdown(t: Translator, federalCost: number, stateCost: number): string {
    return stateCost === 0 ? "" : ` ${t("resultsIncrementalCostBreakdown", {
        federalCost: formatWholeDollars(federalCost),
        stateCost: formatWholeDollars(stateCost),
    })}`;
}

function StudentBreakdownSection({studentName, costChartPoints, t}: StudentBreakdownProps) {
    const subsectionId = useId();
    return (
        <section aria-labelledby={subsectionId}>
            <h3 id={subsectionId}>{studentName}</h3>
            <StudentCostChart points={costChartPoints} t={t}/>
        </section>
    );
}

export function AotcResult({
                               stayWithinVitaScope,
                               claimantTaxRules,
                               claimantRefundableIneligible,
                               claimantAgi,
                               claimantTaxBeforeNonrefundableCredits,
                               claimantNonrefundableCredits,
                               studentNames,
                               studentExpenseCosts,
                               setOptimalAotcInputs,
                               t,
                           }: AotcResultProps) {
    const headingId = useId();
    const lastEmittedInputsKeyRef = useRef<string>("");

    const evaluation = useMemo(() => {
        const tiMinusNonrefundable =
            claimantTaxBeforeNonrefundableCredits - claimantNonrefundableCredits;

        const baseInput: AotcInput = {
            agi: claimantAgi,
            refundableIneligible: claimantRefundableIneligible,
            students: [],
        };

        const optimalInput = optimizeAotc({
            rules: claimantTaxRules,
            tiMinusNonrefundable,
            stayWithinVitaScope,
            input: baseInput,
            expenseCosts: studentExpenseCosts,
        });

        const aotcResult = calculateAotc(claimantTaxRules, optimalInput);
        const usableTaxHeadroom = Math.max(0, tiMinusNonrefundable);
        const usableCredit =
            aotcResult.refundableCredit +
            Math.min(usableTaxHeadroom, aotcResult.nonrefundableCredit);
        const unusableNonrefundableCredit = Math.max(
            0,
            aotcResult.nonrefundableCredit - usableTaxHeadroom,
        );

        const perStudent = optimalInput.students.map((optStudent, i) => {
            const candidates = studentExpenseCosts[i];
            const baseline = candidates[0];
            const chosen = candidates.find(
                (c) => c.aotcQualifiedExpenses === optStudent.aotcQualifiedExpenses,
            );

            const baseFederalCost = baseline && !("errorCode" in baseline) ? baseline.federalCost : 0;
            const baseStateCost = baseline && !("errorCode" in baseline) ? baseline.stateCost : 0;
            const chosenFederalCost = chosen && !("errorCode" in chosen) ? chosen.federalCost : 0;
            const chosenStateCost = chosen && !("errorCode" in chosen) ? chosen.stateCost : 0;
            const chosenCost = chosenFederalCost + chosenStateCost;
            const federalIncrementalCost = chosenFederalCost - baseFederalCost;
            const stateIncrementalCost = chosenStateCost - baseStateCost;

            const costChartPoints: StudentCostChartPoint[] = candidates.flatMap((studentExpenseCost) => {
                if ("errorCode" in studentExpenseCost) {
                    return [];
                }
                const aotcQualifiedExpenses = studentExpenseCost.aotcQualifiedExpenses;
                if (aotcQualifiedExpenses === undefined) {
                    return [];
                }
                if (stayWithinVitaScope && studentExpenseCost.outOfScopeForVITA &&
                    aotcQualifiedExpenses !== optStudent.aotcQualifiedExpenses) {
                    return [];
                }
                const pointInput: AotcInput = {
                    ...optimalInput,
                    students: optimalInput.students.map((value, optIdx) =>
                        i === optIdx ? {aotcQualifiedExpenses} : value,
                    ),
                };
                const pointAotcResult = calculateAotc(claimantTaxRules, pointInput);
                const pointUsableCredit =
                    pointAotcResult.refundableCredit +
                    Math.min(usableTaxHeadroom, pointAotcResult.nonrefundableCredit);
                return [{
                    aotcQualifiedExpenses,
                    cost: studentExpenseCost.federalCost + studentExpenseCost.stateCost,
                    federalCost: studentExpenseCost.federalCost,
                    stateCost: studentExpenseCost.stateCost,
                    credit: pointUsableCredit,
                    outOfScopeForVITA: studentExpenseCost.outOfScopeForVITA,
                }];
            });

            return {
                studentName: studentNames[i],
                aotcQualifiedExpenses: optStudent.aotcQualifiedExpenses,
                cost: chosenCost,
                incrementalCost: federalIncrementalCost + stateIncrementalCost,
                federalIncrementalCost,
                stateIncrementalCost,
                costChartPoints,
            };
        });

        const totalIncrementalCost = perStudent.reduce((sum, s) => sum + s.incrementalCost, 0);
        const totalFederalIncrementalCost = perStudent.reduce((sum, s) => sum + s.federalIncrementalCost, 0);
        const totalStateIncrementalCost = perStudent.reduce((sum, s) => sum + s.stateIncrementalCost, 0);
        const netBenefit = usableCredit - totalIncrementalCost;

        return {
            optimalInput,
            perStudent,
            usableCredit,
            unusableNonrefundableCredit,
            totalIncrementalCost,
            totalFederalIncrementalCost,
            totalStateIncrementalCost,
            netBenefit,
        };
    }, [
        stayWithinVitaScope,
        claimantTaxRules,
        claimantRefundableIneligible,
        claimantAgi,
        claimantTaxBeforeNonrefundableCredits,
        claimantNonrefundableCredits,
        studentNames,
        studentExpenseCosts,
    ]);

    useEffect(() => {
        const serialized = JSON.stringify({
            claimantTaxRules,
            optimalInput: evaluation.optimalInput,
        });
        if (lastEmittedInputsKeyRef.current === serialized) {
            return;
        }
        lastEmittedInputsKeyRef.current = serialized;
        setOptimalAotcInputs(evaluation.optimalInput);
    }, [evaluation.optimalInput, claimantTaxRules, setOptimalAotcInputs]);

    return (
        <section aria-labelledby={headingId}>
            <h2 id={headingId} style={{textAlign: "center"}}>
                {t("resultsSectionTitle")}
            </h2>
            <ul>
                {evaluation.perStudent.map((student, idx) => (
                    <li key={idx}>
                        <strong>{student.studentName}</strong>: {t("resultsAotcQualifiedExpenses")}{" "}
                        {formatWholeDollars(student.aotcQualifiedExpenses)}, {t("resultsIncrementalCost")}{" "}
                        {formatWholeDollars(student.incrementalCost)}
                        {incrementalCostBreakdown(t, student.federalIncrementalCost, student.stateIncrementalCost)}
                    </li>
                ))}
            </ul>
            <div>
                <p>
                    {t("resultsUsableAotc")}: {formatWholeDollars(evaluation.usableCredit)}
                </p>
                {evaluation.unusableNonrefundableCredit > 0 && (
                    <p>
                        {t("resultsUnusableCredits")}:{" "}
                        {formatWholeDollars(evaluation.unusableNonrefundableCredit)}
                    </p>
                )}
                <p>
                    {t("resultsTotalIncrementalCost")}: {formatWholeDollars(evaluation.totalIncrementalCost)}
                    {incrementalCostBreakdown(
                        t,
                        evaluation.totalFederalIncrementalCost,
                        evaluation.totalStateIncrementalCost,
                    )}
                </p>
                <p>
                    {t("resultsNetBenefit")}: {formatWholeDollars(evaluation.netBenefit)}
                </p>
            </div>
            {evaluation.perStudent.map((student, idx) => (
                <StudentBreakdownSection
                    key={idx}
                    studentName={student.studentName}
                    costChartPoints={student.costChartPoints}
                    t={t}
                />
            ))}
        </section>
    );
}
