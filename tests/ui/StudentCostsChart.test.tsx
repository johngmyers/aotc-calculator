import {Children, cloneElement, isValidElement, type ReactElement, type ReactNode} from "react";
import {cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";
import {
    buildRoundTicks,
    computeAlignedDomains,
    StudentCostChart,
    type StudentCostChartPoint,
} from "../../src/ui/StudentCostChart.js";
import {makePigLatinTranslator} from "./pigLatin.js";

afterEach(() => {
    cleanup();
});

// JSDOM reports 0x0 layout boxes, so ResponsiveContainer skips rendering children unless given fixed dimensions.
vi.mock("recharts", async (importOriginal) => {
    const actual = await importOriginal<typeof import("recharts")>();
    return {
        ...actual,
        ResponsiveContainer: ({children}: { children: ReactNode }) => (
            <div style={{width: 800, height: 300}}>
                {Children.map(children, (child) =>
                    isValidElement(child)
                        ? cloneElement(child as ReactElement<{ width?: number; height?: number }>, {
                            width: 800,
                            height: 300,
                        })
                        : child,
                )}
            </div>
        ),
    };
});

const samplePoints: StudentCostChartPoint[] = [
    {qualifiedExpenses: 100, cost: 0, federalCost: 0, stateCost: 0, credit: 100, outOfScopeForVITA: false},
    {qualifiedExpenses: 2000, cost: 132, federalCost: 132, stateCost: 0, credit: 2000, outOfScopeForVITA: false},
    {qualifiedExpenses: 4000, cost: 352, federalCost: 352, stateCost: 0, credit: 2500, outOfScopeForVITA: false},
    {qualifiedExpenses: 5000, cost: 462, federalCost: 462, stateCost: 0, credit: 2500, outOfScopeForVITA: false},
];

describe("StudentCostChart", () => {
    const t = makePigLatinTranslator();
    it("renders both series paths and Pig Latin translated axis/legend labels", async () => {
        const {container} = render(<StudentCostChart points={samplePoints} creditLabel={t("chartAotcLabel")} t={t}/>);

        await waitFor(() => {
            expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(2);
        });

        expect(screen.getAllByText("Otaltay ostcay").length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText("AOTC-ay").length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText("Ostcay")).toBeTruthy();
        expect(screen.getByText("Udentstay'say ualifiedqay expensesyay")).toBeTruthy();
    });

    it("does not clip lower AOTC values when axes align at the selected point", async () => {
        const t = makePigLatinTranslator();
        const selectedPoint = samplePoints[0];
        const {creditDomain, costDomain, creditTicks} = computeAlignedDomains(
            samplePoints,
            selectedPoint.qualifiedExpenses,
        );
        const minCredit = Math.min(...samplePoints.map((p) => p.credit));
        const maxCredit = Math.max(...samplePoints.map((p) => p.credit));

        expect(creditDomain[0]).toBeLessThanOrEqual(minCredit);
        expect(creditDomain[1]).toBeGreaterThanOrEqual(maxCredit);
        expect(creditTicks[0]).toBeLessThanOrEqual(minCredit);
        expect(creditDomain[1] - creditDomain[0]).toBeCloseTo(costDomain[1] - costDomain[0], 6);

        render(
            <StudentCostChart
                points={samplePoints}
                selectedQualifiedExpenses={selectedPoint.qualifiedExpenses}
                creditLabel={t("chartAotcLabel")}
                t={t}
            />,
        );

        await waitFor(() => {
            expect(screen.getAllByText("$0").length).toBeGreaterThanOrEqual(1);
        });
    });

    it("handles an empty points array without crashing", async () => {
        const {container} = render(<StudentCostChart points={[]} creditLabel={t("chartAotcLabel")} t={t}/>);

        await waitFor(() => {
            expect(container.querySelector("[data-stale='false']")).toBeTruthy();
        });
    });

    it("settles deferred updates when points prop changes", async () => {
        const {container, rerender} = render(<StudentCostChart points={samplePoints} creditLabel={t("chartAotcLabel")}
                                                               t={t}/>);

        await waitFor(() => {
            expect(container.querySelector("[data-stale='false']")).toBeTruthy();
        });

        const updatedPoints: StudentCostChartPoint[] = [
            {
                qualifiedExpenses: 1000,
                cost: 200,
                federalCost: 200,
                stateCost: 0,
                credit: 1000,
                outOfScopeForVITA: false
            },
            {
                qualifiedExpenses: 4000,
                cost: 500,
                federalCost: 500,
                stateCost: 0,
                credit: 2500,
                outOfScopeForVITA: false
            },
        ];

        rerender(<StudentCostChart points={updatedPoints} creditLabel={t("chartAotcLabel")} t={t}/>);

        await waitFor(() => {
            expect(container.querySelector("[data-stale='false']")).toBeTruthy();
            expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(2);
        });
    });

    it("shows a federal-only line and total, federal, and state costs in the hover when state costs exist", async () => {
        const pointsWithStateCost: StudentCostChartPoint[] = [
            {
                qualifiedExpenses: 100,
                cost: 100,
                federalCost: 80,
                stateCost: 20,
                credit: 100,
                outOfScopeForVITA: false
            },
            {
                qualifiedExpenses: 2000,
                cost: 300,
                federalCost: 220,
                stateCost: 80,
                credit: 2000,
                outOfScopeForVITA: false
            },
        ];
        const {container} = render(<StudentCostChart points={pointsWithStateCost} creditLabel={t("chartAotcLabel")}
                                                     t={t}/>);

        await waitFor(() => {
            expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(3);
        });

        const surface = container.querySelector(".recharts-surface");
        expect(surface).toBeTruthy();
        fireEvent.mouseMove(surface!, {clientX: 120, clientY: 140});

        await waitFor(() => {
            const tooltipItems = container.querySelectorAll(".recharts-tooltip-item");
            expect(Array.from(tooltipItems, (item) => item.textContent)).toEqual([
                "Otaltay ostcay: $100",
                "Ederalfay-onlyyay ostcay: $80",
                "Atestay ostcay: $20",
                "AOTC-ay: $100",
            ]);
        });
    });

    it("uses distinct line patterns for federal-only cost and AOTC", async () => {
        const pointsWithStateCost: StudentCostChartPoint[] = [
            {
                qualifiedExpenses: 100,
                cost: 100,
                federalCost: 80,
                stateCost: 20,
                credit: 100,
                outOfScopeForVITA: false
            },
            {
                qualifiedExpenses: 2000,
                cost: 300,
                federalCost: 220,
                stateCost: 80,
                credit: 2000,
                outOfScopeForVITA: false
            },
        ];
        const {container} = render(<StudentCostChart points={pointsWithStateCost} creditLabel={t("chartAotcLabel")}
                                                     t={t}/>);

        await waitFor(() => {
            expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(3);
        });

        const curves = Array.from(container.querySelectorAll(".recharts-line-curve"));
        expect(curves.map((curve) => curve.getAttribute("stroke-dasharray"))).toEqual([
            null,
            "12 6",
            "2 6",
        ]);
        expect(curves[2].getAttribute("stroke-linecap")).toBe("round");
    });

    it("renders the selected LLC credit line with the AOTC style and LLC axis label", async () => {
        const llcPoints: StudentCostChartPoint[] = [
            {qualifiedExpenses: 1000, cost: 100, federalCost: 100, stateCost: 0, credit: 600, outOfScopeForVITA: false},
            {
                qualifiedExpenses: 2000,
                cost: 200,
                federalCost: 200,
                stateCost: 0,
                credit: 1200,
                outOfScopeForVITA: false
            },
        ];
        const {container} = render(<StudentCostChart points={llcPoints} creditLabel={t("chartLlcLabel")} t={t}/>);

        await waitFor(() => {
            expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(2);
        });

        expect(screen.getByText("Ostcay")).toBeTruthy();
        expect(screen.queryByText("AOTC-ay")).toBeNull();
        expect(screen.getAllByText("LLC-ay").length).toBeGreaterThanOrEqual(1);
        const creditCurve = container.querySelectorAll(".recharts-line-curve")[1];
        expect(creditCurve.getAttribute("stroke")).toBe("#0d9488");
        expect(creditCurve.getAttribute("stroke-dasharray")).toBe("2 6");
        expect(creditCurve.getAttribute("stroke-linecap")).toBe("round");
    });

    it("shows LLC in the hover and omits AOTC when hovering an LLC-only point", async () => {
        const llcPoints: StudentCostChartPoint[] = [
            {qualifiedExpenses: 1000, cost: 50, federalCost: 50, stateCost: 0, credit: 200, outOfScopeForVITA: false},
            {qualifiedExpenses: 2000, cost: 100, federalCost: 100, stateCost: 0, credit: 400, outOfScopeForVITA: false},
        ];
        const {container} = render(<StudentCostChart points={llcPoints} creditLabel={t("chartLlcLabel")} t={t}/>);

        await waitFor(() => {
            expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(2);
        });

        const surface = container.querySelector(".recharts-surface");
        expect(surface).toBeTruthy();
        fireEvent.mouseMove(surface!, {clientX: 120, clientY: 140});

        await waitFor(() => {
            const tooltipItems = container.querySelectorAll(".recharts-tooltip-item");
            expect(Array.from(tooltipItems, (item) => item.textContent)).toEqual([
                "Otaltay ostcay: $50",
                "LLC-ay: $200",
            ]);
        });
    });

    it("shows AOTC in the hover and omits LLC when hovering an AOTC-only point", async () => {
        const {container} = render(
            <StudentCostChart points={samplePoints} creditLabel={t("chartAotcLabel")} t={t}/>,
        );

        await waitFor(() => {
            expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(2);
        });

        const surface = container.querySelector(".recharts-surface");
        expect(surface).toBeTruthy();
        fireEvent.mouseMove(surface!, {clientX: 120, clientY: 140});

        await waitFor(() => {
            const tooltipItems = container.querySelectorAll(".recharts-tooltip-item");
            expect(Array.from(tooltipItems, (item) => item.textContent)).toEqual([
                "Otaltay ostcay: $0",
                "AOTC-ay: $100",
            ]);
        });
    });

    it("keeps cost legend labels in a consistent order", async () => {
        const pointsWithStateCost: StudentCostChartPoint[] = [
            {qualifiedExpenses: 100, cost: 100, federalCost: 80, stateCost: 20, credit: 100, outOfScopeForVITA: false},
            {
                qualifiedExpenses: 2000,
                cost: 300,
                federalCost: 220,
                stateCost: 80,
                credit: 2000,
                outOfScopeForVITA: false
            },
        ];
        const {container, rerender} = render(
            <StudentCostChart points={pointsWithStateCost} creditLabel={t("chartAotcLabel")} t={t}/>,
        );

        await waitFor(() => {
            expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(3);
        });

        expect(Array.from(container.querySelectorAll(".recharts-legend-item-text"), (item) => item.textContent))
            .toEqual(["Otaltay ostcay", "Ederalfay-onlyyay ostcay", "AOTC-ay"]);

        rerender(
            <StudentCostChart points={pointsWithStateCost} creditLabel={t("chartLlcLabel")} t={t}/>,
        );

        expect(Array.from(container.querySelectorAll(".recharts-legend-item-text"), (item) => item.textContent))
            .toEqual(["Otaltay ostcay", "Ederalfay-onlyyay ostcay", "LLC-ay"]);
    });
});

describe("computeAlignedDomains", () => {
    it("aligns left and right domains with identical spans offset by the selected point's net benefit", () => {
        const selectedPoint = samplePoints[0];
        const {costDomain, creditDomain} = computeAlignedDomains(samplePoints, selectedPoint.qualifiedExpenses);
        const selectedNetBenefit = selectedPoint.credit - selectedPoint.cost;

        const costSpan = costDomain[1] - costDomain[0];
        const creditSpan = creditDomain[1] - creditDomain[0];

        expect(creditSpan).toBeCloseTo(costSpan, 6);
        expect(creditDomain[0] - costDomain[0]).toBeCloseTo(selectedNetBenefit, 6);
        expect(creditDomain[1] - costDomain[1]).toBeCloseTo(selectedNetBenefit, 6);
    });

    it("does not anchor axes to 0 when values sit well above 0", () => {
        const elevatedPoints: StudentCostChartPoint[] = [
            {
                qualifiedExpenses: 2000,
                cost: 8000,
                federalCost: 8000,
                stateCost: 0,
                credit: 9000,
                outOfScopeForVITA: false
            },
            {
                qualifiedExpenses: 4000,
                cost: 8500,
                federalCost: 8500,
                stateCost: 0,
                credit: 10000,
                outOfScopeForVITA: false
            },
        ];

        const {costDomain, creditDomain} = computeAlignedDomains(elevatedPoints);
        expect(costDomain[0]).toBeGreaterThan(7000);
        expect(creditDomain[0]).toBeGreaterThan(8500);
    });

    it("returns round ticks on [0, 100] when points is empty", () => {
        const {costDomain, creditDomain, costTicks, creditTicks} = computeAlignedDomains([]);
        expect(costDomain).toEqual([0, 100]);
        expect(creditDomain).toEqual([0, 100]);
        expect(costTicks).toEqual(buildRoundTicks(0, 100));
        expect(creditTicks).toEqual(buildRoundTicks(0, 100));
    });

    it("generates round tick values anchored at 0 when 0 falls inside the domain", () => {
        const ticks = buildRoundTicks(-44, 2600, 5);
        expect(ticks).toContain(0);
        for (const tick of ticks) {
            expect(tick % 500 === 0 || tick % 1000 === 0).toBe(true);
        }
    });

    it("aligns axes at the optimizer-selected point", () => {
        const selectedPoint = samplePoints[0];
        const {costDomain, creditDomain} = computeAlignedDomains(samplePoints, selectedPoint.qualifiedExpenses);

        expect(creditDomain[0] - costDomain[0]).toBeCloseTo(selectedPoint.credit - selectedPoint.cost, 6);
    });
});
