import {useEffect, useId, useMemo, useRef} from "react";
import {type AotcInput, calculateAotc} from "../calc/calculateAotc.js";
import {calculateLlc} from "../calc/calculateLlc.js";
import type {FederalTaxRules} from "../calc/calculateTaxes.js";
import {
    optimizeEducation,
    type OptimizedEducationInput,
    type StudentExpenseCosts,
} from "../calc/optimizeEducation.js";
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
    setOptimalEducationInput: (nextInput: OptimizedEducationInput) => void;
    t: Translator;
};

type StudentBreakdownProps = {
    studentName: string;
    costChartPoints: readonly StudentCostChartPoint[];
    selectedQualifiedExpenses: number;
    creditLabel: string;
    t: Translator;
};

function incrementalCostBreakdown(t: Translator, federalCost: number, stateCost: number): string {
    return stateCost === 0 ? "" : ` ${t("resultsIncrementalCostBreakdown", {
        federalCost: formatWholeDollars(federalCost),
        stateCost: formatWholeDollars(stateCost),
    })}`;
}

function StudentBreakdownSection({
                                     studentName,
                                     costChartPoints,
                                     selectedQualifiedExpenses,
                                     creditLabel,
                                     t,
                                 }: StudentBreakdownProps) {
    const subsectionId = useId();
    return (
        <section aria-labelledby={subsectionId}>
            <h3 id={subsectionId}>{studentName}</h3>
            <StudentCostChart
                points={costChartPoints}
                selectedQualifiedExpenses={selectedQualifiedExpenses}
                creditLabel={creditLabel}
                t={t}
            />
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
                               setOptimalEducationInput,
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

        const optimalInput = optimizeEducation({
            rules: claimantTaxRules,
            tiMinusNonrefundable,
            stayWithinVitaScope,
            input: baseInput,
            expenseCosts: studentExpenseCosts,
        });

        const selectedExpenseCosts = optimalInput.students.map((optStudent, i) => {
            const candidates = studentExpenseCosts[i];
            return candidates.find(
                (candidate) => candidate.aotcQualifiedExpenses === optStudent.aotcQualifiedExpenses
                    && candidate.llcQualifiedExpenses === optStudent.llcQualifiedExpenses,
            ) ?? candidates[0];
        });
        const hasAotcCandidates = studentExpenseCosts.length === 0 || studentExpenseCosts.some((candidates) =>
            candidates.some((candidate) => candidate.aotcQualifiedExpenses !== undefined),
        );
        const aotcResult = calculateAotc(claimantTaxRules, optimalInput);
        const llcResult = calculateLlc(claimantTaxRules, optimalInput);
        const usableTaxHeadroom = Math.max(0, tiMinusNonrefundable);
        const usableNonrefundableAotc = Math.min(
            usableTaxHeadroom,
            aotcResult.nonrefundableCredit,
        );
        const usableAotc = aotcResult.refundableCredit + usableNonrefundableAotc;
        const usableLlc = Math.min(
            usableTaxHeadroom - usableNonrefundableAotc,
            llcResult.nonrefundableCredit,
        );
        const unusableNonrefundableCredit = Math.max(
            0,
            aotcResult.nonrefundableCredit + llcResult.nonrefundableCredit - usableTaxHeadroom,
        );

        const perStudent = optimalInput.students.map((optStudent, i) => {
            const candidates = studentExpenseCosts[i];
            const baseline = candidates[0];
            const chosen = selectedExpenseCosts[i];

            const baseFederalCost = !("errorCode" in baseline) ? baseline.federalCost : 0;
            const baseStateCost = !("errorCode" in baseline) ? baseline.stateCost : 0;
            const chosenFederalCost = !("errorCode" in chosen) ? chosen.federalCost : 0;
            const chosenStateCost = !("errorCode" in chosen) ? chosen.stateCost : 0;
            const chosenCost = chosenFederalCost + chosenStateCost;
            const federalIncrementalCost = chosenFederalCost - baseFederalCost;
            const stateIncrementalCost = chosenStateCost - baseStateCost;

            const isLlc = optStudent.llcQualifiedExpenses !== undefined;
            const otherStudentsInput: AotcInput = {
                ...optimalInput,
                students: optimalInput.students.filter((_, studentIndex) => i !== studentIndex),
            };
            const otherStudentsAotcResult = calculateAotc(claimantTaxRules, otherStudentsInput);
            const otherStudentsLlcResult = calculateLlc(claimantTaxRules, otherStudentsInput);
            const otherStudentsNonrefundableCredit =
                otherStudentsAotcResult.nonrefundableCredit + otherStudentsLlcResult.nonrefundableCredit;
            const otherStudentsCreditUsage = {
                remainingHeadroom: Math.max(0, usableTaxHeadroom - otherStudentsNonrefundableCredit),
                aotcRefundableCredit: otherStudentsAotcResult.refundableCredit,
                aotcNonrefundableCredit: otherStudentsAotcResult.nonrefundableCredit,
                llcCredit: otherStudentsLlcResult.nonrefundableCredit,
            };
            const chartCandidates = candidates.flatMap((expenseCost) => {
                if ("errorCode" in expenseCost) {
                    return [];
                }
                const qualifiedExpenses = isLlc
                    ? expenseCost.llcQualifiedExpenses
                    : expenseCost.aotcQualifiedExpenses;
                if (qualifiedExpenses === undefined) {
                    return [];
                }
                if (
                    stayWithinVitaScope &&
                    expenseCost.outOfScopeForVITA &&
                    qualifiedExpenses !== (optStudent.llcQualifiedExpenses ?? optStudent.aotcQualifiedExpenses)
                ) {
                    return [];
                }
                return [{expenseCost, qualifiedExpenses}];
            });
            const costChartPoints: StudentCostChartPoint[] = chartCandidates.map(({expenseCost, qualifiedExpenses}) => {
                const pointInput: AotcInput = {
                    ...optimalInput,
                    students: optimalInput.students.map((value, optIdx) =>
                        i === optIdx
                            ? isLlc
                                ? {llcQualifiedExpenses: qualifiedExpenses}
                                : {aotcQualifiedExpenses: qualifiedExpenses}
                            : value,
                    ),
                };
                const commonPoint = {
                    qualifiedExpenses,
                    cost: expenseCost.federalCost + expenseCost.stateCost,
                    federalCost: expenseCost.federalCost,
                    stateCost: expenseCost.stateCost,
                    outOfScopeForVITA: expenseCost.outOfScopeForVITA,
                };

                if (isLlc) {
                    const pointLlcResult = calculateLlc(claimantTaxRules, pointInput);
                    return {
                        ...commonPoint,
                        credit: Math.min(
                            otherStudentsCreditUsage.remainingHeadroom,
                            Math.max(
                                0,
                                pointLlcResult.nonrefundableCredit - otherStudentsCreditUsage.llcCredit,
                            ),
                        ),
                    };
                }

                const pointAotcResult = calculateAotc(claimantTaxRules, pointInput);
                const pointRefundableAotc = Math.max(
                    0,
                    pointAotcResult.refundableCredit - otherStudentsCreditUsage.aotcRefundableCredit,
                );
                const pointNonrefundableAotc = Math.max(
                    0,
                    pointAotcResult.nonrefundableCredit - otherStudentsCreditUsage.aotcNonrefundableCredit,
                );
                return {
                    ...commonPoint,
                    credit: pointRefundableAotc + Math.min(
                        otherStudentsCreditUsage.remainingHeadroom,
                        pointNonrefundableAotc,
                    ),
                };
            }).sort((a, b) => a.qualifiedExpenses - b.qualifiedExpenses);

            return {
                studentName: studentNames[i],
                qualifiedExpenses: chosen.llcQualifiedExpenses ?? chosen.aotcQualifiedExpenses ?? 0,
                isLlc: chosen.llcQualifiedExpenses !== undefined,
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
        const netBenefit = usableAotc + usableLlc - totalIncrementalCost;

        return {
            optimalInput,
            perStudent,
            hasAotcCandidates,
            usableAotc,
            usableLlc,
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
        setOptimalEducationInput(evaluation.optimalInput);
    }, [evaluation.optimalInput, claimantTaxRules, setOptimalEducationInput]);

    return (
        <section aria-labelledby={headingId}>
            <h2 id={headingId} style={{textAlign: "center"}}>
                {t("resultsSectionTitle")}
            </h2>
            <ul>
                {evaluation.perStudent.map((student, idx) => (
                    <li key={idx}>
                        <strong>{student.studentName}</strong>: {t(student.isLlc ? "resultsLlcQualifiedExpenses" : "resultsAotcQualifiedExpenses")}{" "}
                        {formatWholeDollars(student.qualifiedExpenses)}, {t("resultsIncrementalCost")}{" "}
                        {formatWholeDollars(student.incrementalCost)}
                        {incrementalCostBreakdown(t, student.federalIncrementalCost, student.stateIncrementalCost)}
                    </li>
                ))}
            </ul>
            <div>
                {evaluation.hasAotcCandidates && (
                    <p>
                        {t("resultsUsableAotc")}: {formatWholeDollars(evaluation.usableAotc)}
                    </p>
                )}
                {evaluation.usableLlc > 0 && (
                    <p>
                        {t("resultsUsableLlc")}: {formatWholeDollars(evaluation.usableLlc)}
                    </p>
                )}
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
                    selectedQualifiedExpenses={student.qualifiedExpenses}
                    creditLabel={t(student.isLlc ? "chartLlcLabel" : "chartAotcLabel")}
                    t={t}
                />
            ))}
        </section>
    );
}
