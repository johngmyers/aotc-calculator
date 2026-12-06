import type {EducationCreditCandidate} from "./generateEducationCandidates.js";

function pruneRegimeCandidates(
    candidates: readonly EducationCreditCandidate[],
): EducationCreditCandidate[] {
    const candidatesByCost = new Map<number, EducationCreditCandidate[]>();
    for (const candidate of candidates) {
        const sameCostCandidates = candidatesByCost.get(candidate.cost) ?? [];
        sameCostCandidates.push(candidate);
        candidatesByCost.set(candidate.cost, sameCostCandidates);
    }

    const retained = new Set<EducationCreditCandidate>();
    const lowerCostCandidates: EducationCreditCandidate[] = [];
    for (const [, sameCostCandidates] of [...candidatesByCost].sort(([a], [b]) => a - b)) {
        for (const candidate of sameCostCandidates) {
            if (!lowerCostCandidates.some((other) =>
                other.nonrefundableCredit === candidate.nonrefundableCredit &&
                other.adjustedBenefit >= candidate.adjustedBenefit &&
                other.refundableBenefit >= candidate.refundableBenefit &&
                (other.adjustedBenefit > candidate.adjustedBenefit ||
                    other.refundableBenefit > candidate.refundableBenefit),
            )) {
                retained.add(candidate);
            }
        }
        lowerCostCandidates.push(...sameCostCandidates);
    }

    return candidates.filter((candidate) => retained.has(candidate));
}

export function pruneDominatedEducationCandidates(
    candidates: readonly EducationCreditCandidate[],
): EducationCreditCandidate[] {
    const candidatesByStudent = new Map<
        number,
        Map<EducationCreditCandidate["regime"], EducationCreditCandidate[]>
    >();
    for (const candidate of candidates) {
        const candidatesByRegime = candidatesByStudent.get(candidate.studentIndex) ?? new Map();
        const sameRegimeCandidates = candidatesByRegime.get(candidate.regime) ?? [];
        sameRegimeCandidates.push(candidate);
        candidatesByRegime.set(candidate.regime, sameRegimeCandidates);
        candidatesByStudent.set(candidate.studentIndex, candidatesByRegime);
    }

    const retained = new Set<EducationCreditCandidate>();
    for (const candidatesByRegime of candidatesByStudent.values()) {
        for (const regimeCandidates of candidatesByRegime.values()) {
            pruneRegimeCandidates(regimeCandidates).forEach((candidate) => retained.add(candidate));
        }
    }
    return candidates.filter((candidate) => retained.has(candidate));
}