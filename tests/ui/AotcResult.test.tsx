import {cleanup, render, screen, within} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";
import {AotcResult} from "../../src/ui/AotcResult.js";
import {FederalRules} from "../../src/rules/federal.js";
import type {StudentExpenseCost, StudentExpenseCosts} from "../../src/calc/optimizeEducation.js";
import type {AotcInput} from "../../src/calc/calculateAotc.js";
import {makePigLatinTranslator} from "./pigLatin.js";

vi.mock("../../src/ui/StudentCostChart.js", () => ({
    StudentCostChart: ({points, selectedQualifiedExpenses}: {
        points: readonly unknown[];
        selectedQualifiedExpenses?: number;
    }) => (
        <div
            className="recharts-responsive-container"
            data-chart-points={JSON.stringify(points)}
            data-selected-qualified-expenses={selectedQualifiedExpenses}
        />
    ),
}));

afterEach(() => {
    cleanup();
});

const rules2026Mfj = FederalRules[2026].mfj!;

function defaultProps(
    overrides: Partial<Parameters<typeof AotcResult>[0]> = {},
) {
    return {
        stayWithinVitaScope: false,
        claimantTaxRules: rules2026Mfj,
        claimantRefundableIneligible: false,
        claimantAgi: 80_000,
        claimantTaxBeforeNonrefundableCredits: 10_000,
        claimantNonrefundableCredits: 2_000,
        studentNames: ["Honoria"],
        studentExpenseCosts: [
            [
                {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {aotcQualifiedExpenses: 2_000, federalCost: 150, stateCost: 50, outOfScopeForVITA: false},
                {aotcQualifiedExpenses: 4_000, federalCost: 500, stateCost: 300, outOfScopeForVITA: false},
            ],
        ] as readonly StudentExpenseCosts[],
        setOptimalEducationInput: vi.fn<(nextInput: AotcInput) => void>(),
        t: makePigLatinTranslator(),
        ...overrides,
    };
}

describe("AotcResult", () => {
    it("renders per-student qualified expenses, incremental cost, and household summary in whole dollars", () => {
        const props = defaultProps();
        render(<AotcResult {...props} />);

        const section = screen.getByRole("region", {name: "Esultsray"});
        const items = within(section).getAllByRole("listitem");
        expect(items).toHaveLength(1);
        expect(items[0].textContent).toContain("Honoria");
        expect(items[0].textContent).toContain("Ualifiedqay AOTC-ay expensesyay");
        expect(items[0].textContent).toContain("$2,000");
        expect(items[0].textContent).toContain("Incrementalyay ostcay");
        expect(items[0].textContent).toContain("$200");

        expect(section.textContent).toContain("Usableyay AOTC-ay: $2,000");
        expect(section.textContent).not.toContain("Unusableyay onrefundablenay editscray");
        expect(section.textContent).toContain("Otaltay incrementalyay ostcay: $200");
        expect(section.textContent).toContain("Etnay enefitbay: $1,800");
        expect(section.querySelector(".recharts-responsive-container")?.getAttribute("data-selected-qualified-expenses"))
            .toBe("2000");
    });

    it("computes incremental cost relative to baseline expense cost across multiple students", () => {
        const props = defaultProps({
            studentNames: ["Honoria", "Bertie"],
            studentExpenseCosts: [
                [
                    {aotcQualifiedExpenses: 0, federalCost: 300, stateCost: 0, outOfScopeForVITA: false},
                    {aotcQualifiedExpenses: 4_000, federalCost: 1_100, stateCost: 0, outOfScopeForVITA: false},
                ],
                [
                    {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                ],
            ],
        });

        render(<AotcResult {...props} />);

        const section = screen.getByRole("region", {name: "Esultsray"});
        const items = within(section).getAllByRole("listitem");
        expect(items[0].textContent).toContain("Honoria");
        expect(items[0].textContent).toContain("Incrementalyay ostcay $800");
        expect(items[1].textContent).toContain("Bertie");
        expect(items[1].textContent).toContain("Incrementalyay ostcay $0");
        expect(section.textContent).toContain("Otaltay incrementalyay ostcay: $800");
        expect(section.textContent).toContain("Etnay enefitbay: $1,700");
    });

    it("computes tax headroom internally and shows unusable nonrefundable credit only when nonzero", () => {
        const props = defaultProps({
            claimantRefundableIneligible: true,
            claimantTaxBeforeNonrefundableCredits: 2_500,
            claimantNonrefundableCredits: 2_000,
            studentExpenseCosts: [
                [
                    {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    {aotcQualifiedExpenses: 4_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                ],
            ],
        });

        render(<AotcResult {...props} />);

        const section = screen.getByRole("region", {name: "Esultsray"});
        expect(section.textContent).toContain("Usableyay AOTC-ay: $500");
        expect(section.textContent).toContain("Unusableyay onrefundablenay editscray: $2,000");
        expect(section.textContent).toContain("Otaltay incrementalyay ostcay: $0");
        expect(section.textContent).toContain("Etnay enefitbay: $500");
    });

    it("skips TaxError candidates during optimization and falls back to baseline qualified expenses", () => {
        const errorCandidate = {
            aotcQualifiedExpenses: 4_000,
            errorCode: "OUT_OF_RANGE",
        } as unknown as StudentExpenseCost;

        const props = defaultProps({
            studentNames: ["Honoria"],
            studentExpenseCosts: [
                [
                    {aotcQualifiedExpenses: 0, federalCost: 250, stateCost: 0, outOfScopeForVITA: false},
                    errorCandidate,
                ],
            ],
        });

        render(<AotcResult {...props} />);

        const section = screen.getByRole("region", {name: "Esultsray"});
        const item = within(section).getByRole("listitem");
        expect(item.textContent).toContain("$0");
        expect(item.textContent).toContain("Incrementalyay ostcay $0");
        expect(section.textContent).toContain("Usableyay AOTC-ay: $0");
        expect(section.textContent).toContain("Otaltay incrementalyay ostcay: $0");
        expect(section.textContent).toContain("Etnay enefitbay: $0");
    });

    it("emits the optimal education input once per distinct result and re-emits when inputs change", () => {
        const setOptimalEducationInput = vi.fn<(nextInput: AotcInput) => void>();
        const props = defaultProps({
            studentNames: ["Honoria"],
            setOptimalEducationInput,
        });

        const {rerender} = render(<AotcResult {...props} />);
        expect(setOptimalEducationInput).toHaveBeenCalledTimes(1);
        expect(setOptimalEducationInput).toHaveBeenLastCalledWith({
            agi: 80_000,
            refundableIneligible: false,
            students: [{aotcQualifiedExpenses: 2_000}],
        });

        rerender(<AotcResult {...props} />);
        expect(setOptimalEducationInput).toHaveBeenCalledTimes(1);

        rerender(
            <AotcResult
                {...props}
                claimantRefundableIneligible={true}
                claimantTaxBeforeNonrefundableCredits={2_000}
                claimantNonrefundableCredits={2_000}
            />,
        );
        expect(setOptimalEducationInput).toHaveBeenCalledTimes(2);
        expect(setOptimalEducationInput).toHaveBeenLastCalledWith({
            agi: 80_000,
            refundableIneligible: true,
            students: [{aotcQualifiedExpenses: 0}],
        });
    });

    it("respects stayWithinVitaScope when selecting optimal expenses", () => {
        const studentExpenseCosts: readonly StudentExpenseCosts[] = [
            [
                {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                {aotcQualifiedExpenses: 1_000, federalCost: 100, stateCost: 0, outOfScopeForVITA: false},
                // Would beat $1,000 net benefit ($1,800 vs $900) if in scope, but out of scope.
                {aotcQualifiedExpenses: 2_000, federalCost: 200, stateCost: 0, outOfScopeForVITA: true},
                // Would beat everything ($2,300 net benefit) if in scope, but out of scope.
                {aotcQualifiedExpenses: 4_000, federalCost: 200, stateCost: 0, outOfScopeForVITA: true},
            ],
        ];

        render(
            <AotcResult
                {...defaultProps({
                    stayWithinVitaScope: true,
                    studentExpenseCosts,
                })}
            />,
        );

        const section = screen.getByRole("region", {name: "Esultsray"});
        const item = within(section).getByRole("listitem");
        expect(item.textContent).toContain("Honoria");
        expect(item.textContent).toContain("Ualifiedqay AOTC-ay expensesyay $1,000");
        expect(item.textContent).toContain("Incrementalyay ostcay $100");

        const heading = within(section).getByRole("heading", {level: 3, name: "Honoria"});
        const chartSection = heading.closest("section");
        expect(chartSection).toBeTruthy();
        expect(chartSection?.querySelector(".recharts-responsive-container")).toBeTruthy();
    });

    it("propagates updated studentNames into the rendered results", () => {
        const props = defaultProps({
            studentNames: ["Honoria"],
        });

        const {rerender} = render(<AotcResult {...props} />);
        let section = screen.getByRole("region", {name: "Esultsray"});
        expect(within(section).getAllByRole("listitem")[0].textContent).toContain("Honoria");

        rerender(
            <AotcResult
                {...props}
                studentNames={["Bertie"]}
            />,
        );
        section = screen.getByRole("region", {name: "Esultsray"});
        expect(within(section).getAllByRole("listitem")[0].textContent).toContain("Bertie");
        expect(within(section).getAllByRole("listitem")[0].textContent).not.toContain("Honoria");
    });

    it("renders a nested breakdown section and chart for each student", () => {
        const props = defaultProps({
            studentNames: ["Honoria", "Bertie"],
            studentExpenseCosts: [
                [
                    {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    {aotcQualifiedExpenses: 2_000, federalCost: 150, stateCost: 0, outOfScopeForVITA: false},
                ],
                [
                    {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    {aotcQualifiedExpenses: 4_000, federalCost: 300, stateCost: 0, outOfScopeForVITA: false},
                ],
            ],
        });

        render(<AotcResult {...props} />);

        const outerSection = screen.getByRole("region", {name: "Esultsray"});
        const honoriaHeading = within(outerSection).getByRole("heading", {level: 3, name: "Honoria"});
        const bertieHeading = within(outerSection).getByRole("heading", {level: 3, name: "Bertie"});

        expect(honoriaHeading.closest("section")).toBeTruthy();
        expect(bertieHeading.closest("section")).toBeTruthy();
        expect(honoriaHeading.closest("section")).not.toBe(bertieHeading.closest("section"));
        expect(outerSection.querySelectorAll(".recharts-responsive-container")).toHaveLength(2);
    });

    it("handles an empty student list cleanly", () => {
        const setOptimalEducationInput = vi.fn<(nextInput: AotcInput) => void>();
        const props = defaultProps({
            studentNames: [],
            studentExpenseCosts: [],
            setOptimalEducationInput,
        });

        render(<AotcResult {...props} />);

        const section = screen.getByRole("region", {name: "Esultsray"});
        expect(within(section).queryAllByRole("listitem")).toHaveLength(0);
        expect(within(section).queryAllByRole("heading", {level: 3})).toHaveLength(0);
        expect(section.textContent).toContain("Usableyay AOTC-ay: $0");
        expect(section.textContent).toContain("Otaltay incrementalyay ostcay: $0");
        expect(section.textContent).toContain("Etnay enefitbay: $0");
        expect(setOptimalEducationInput).toHaveBeenCalledTimes(1);
        expect(setOptimalEducationInput).toHaveBeenLastCalledWith({
            agi: 80_000,
            refundableIneligible: false,
            students: [],
        });
    });

    it("does not re-emit the optimal education input when only studentNames changes", () => {
        const setOptimalEducationInput = vi.fn<(nextInput: AotcInput) => void>();
        const props = defaultProps({
            studentNames: ["Honoria"],
            setOptimalEducationInput,
        });

        const {rerender} = render(<AotcResult {...props} />);
        expect(setOptimalEducationInput).toHaveBeenCalledTimes(1);

        rerender(<AotcResult {...props} studentNames={["Bertie"]}/>);
        expect(setOptimalEducationInput).toHaveBeenCalledTimes(1);
    });

    it("falls back to base expenses and keeps only the baseline point in the graph when all candidates are out of scope", () => {
        const allOutOfScope: readonly StudentExpenseCosts[] = [
            [
                {aotcQualifiedExpenses: 0, federalCost: 250, stateCost: 0, outOfScopeForVITA: true},
                {aotcQualifiedExpenses: 4_000, federalCost: 100, stateCost: 0, outOfScopeForVITA: true},
            ],
        ];

        render(
            <AotcResult
                {...defaultProps({
                    stayWithinVitaScope: true,
                    studentExpenseCosts: allOutOfScope,
                })}
            />,
        );

        const section = screen.getByRole("region", {name: "Esultsray"});
        const item = within(section).getByRole("listitem");
        expect(item.textContent).toContain("Honoria");
        expect(item.textContent).toContain("Ualifiedqay AOTC-ay expensesyay $0");
        expect(item.textContent).toContain("Incrementalyay ostcay $0");
        expect(section.textContent).toContain("Usableyay AOTC-ay: $0");
        expect(section.textContent).toContain("Otaltay incrementalyay ostcay: $0");
        expect(section.textContent).toContain("Etnay enefitbay: $0");

        const heading = within(section).getByRole("heading", {level: 3, name: "Honoria"});
        const chartSection = heading.closest("section");
        expect(chartSection).toBeTruthy();
        expect(chartSection?.querySelector(".recharts-responsive-container")).toBeTruthy();
    });

    it("re-emits the optimal education input when claimantAgi changes optimal selection", () => {
        const setOptimalEducationInput = vi.fn<(nextInput: AotcInput) => void>();
        const props = defaultProps({
            claimantAgi: 80_000,
            setOptimalEducationInput,
        });

        const {rerender} = render(<AotcResult {...props} />);
        expect(setOptimalEducationInput).toHaveBeenCalledTimes(1);
        expect(setOptimalEducationInput).toHaveBeenLastCalledWith({
            agi: 80_000,
            refundableIneligible: false,
            students: [{aotcQualifiedExpenses: 2_000}],
        });

        rerender(<AotcResult {...props} claimantAgi={500_000}/>);
        expect(setOptimalEducationInput).toHaveBeenCalledTimes(2);
        expect(setOptimalEducationInput).toHaveBeenLastCalledWith({
            agi: 500_000,
            refundableIneligible: false,
            students: [{aotcQualifiedExpenses: 0}],
        });
    });

    it("omits unusable nonrefundable credit line when unusableNonrefundableCredit is zero", () => {
        const props = defaultProps({
            claimantRefundableIneligible: false,
            claimantTaxBeforeNonrefundableCredits: 10_000,
            claimantNonrefundableCredits: 500,
        });

        render(<AotcResult {...props} />);

        const section = screen.getByRole("region", {name: "Esultsray"});
        expect(section.textContent).not.toContain("Unusableyay onrefundablenay editscray");
    });

    it("shows localized federal and state breakdowns for nonzero incremental state costs", () => {
        render(
            <AotcResult
                {...defaultProps({
                    studentExpenseCosts: [[
                        {aotcQualifiedExpenses: 0, federalCost: 100, stateCost: 50, outOfScopeForVITA: false},
                        {aotcQualifiedExpenses: 2_000, federalCost: 200, stateCost: 75, outOfScopeForVITA: false},
                        {aotcQualifiedExpenses: 4_000, federalCost: 500, stateCost: 300, outOfScopeForVITA: false},
                    ]],
                })}
            />,
        );

        const section = screen.getByRole("region", {name: "Esultsray"});
        const item = within(section).getByRole("listitem");
        expect(item.textContent).toContain("Incrementalyay ostcay $125 ($100 ederalfay, $25 atestay)");
        expect(section.textContent).toContain("Otaltay incrementalyay ostcay: $125 ($100 ederalfay, $25 atestay)");
    });

    it("plots only selected AOTC points when LLC options are available", () => {
        const setOptimalEducationInput = vi.fn<(nextInput: AotcInput) => void>();
        render(
            <AotcResult
                {...defaultProps({
                    setOptimalEducationInput,
                    studentExpenseCosts: [[
                        {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        {llcQualifiedExpenses: 4000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        {aotcQualifiedExpenses: 2_000, federalCost: 150, stateCost: 50, outOfScopeForVITA: false},
                    ]],
                })}
            />,
        );

        expect(setOptimalEducationInput).toHaveBeenLastCalledWith({
            agi: 80_000,
            refundableIneligible: false,
            students: [{aotcQualifiedExpenses: 2_000}],
        });
        const chartPoints = JSON.parse(
            screen.getByRole("region", {name: "Esultsray"})
                .querySelector(".recharts-responsive-container")
                ?.getAttribute("data-chart-points") ?? "[]",
        ) as Array<{ qualifiedExpenses: number; credit: number }>;
        expect(chartPoints).toEqual([
            expect.objectContaining({qualifiedExpenses: 0, credit: 0}),
            expect.objectContaining({qualifiedExpenses: 2_000, credit: 2_000}),
        ]);
    });

    it("reports an LLC-first selection with usable and unusable LLC credit", () => {
        const setOptimalEducationInput = vi.fn<(nextInput: AotcInput) => void>();
        render(
            <AotcResult
                {...defaultProps({
                    claimantTaxBeforeNonrefundableCredits: 2_500,
                    claimantNonrefundableCredits: 2_000,
                    setOptimalEducationInput,
                    studentExpenseCosts: [[
                        {llcQualifiedExpenses: 10_000, federalCost: 100, stateCost: 0, outOfScopeForVITA: false},
                        {llcQualifiedExpenses: 11_000, federalCost: 200, stateCost: 0, outOfScopeForVITA: false},
                        {aotcQualifiedExpenses: 4_000, federalCost: 3_000, stateCost: 0, outOfScopeForVITA: false},
                    ]],
                })}
            />,
        );

        expect(setOptimalEducationInput).toHaveBeenLastCalledWith({
            agi: 80_000,
            refundableIneligible: false,
            students: [{llcQualifiedExpenses: 10_000}],
        });
        const section = screen.getByRole("region", {name: "Esultsray"});
        const item = within(section).getByRole("listitem");
        expect(item.textContent).toContain("Ualifiedqay LLC-ay expensesyay $10,000");
        expect(section.textContent).toContain("Usableyay AOTC-ay: $0");
        expect(section.textContent).toContain("Usableyay LLC-ay: $500");
        expect(section.textContent).toContain("Unusableyay onrefundablenay editscray: $1,500");
        expect(section.textContent).toContain("Otaltay incrementalyay ostcay: $0");
        expect(section.textContent).toContain("Etnay enefitbay: $500");
        const chartPoints = JSON.parse(
            section.querySelector(".recharts-responsive-container")?.getAttribute("data-chart-points") ?? "[]",
        ) as Array<{ qualifiedExpenses: number; cost: number; credit: number }>;
        expect(chartPoints).toEqual([
            expect.objectContaining({qualifiedExpenses: 10_000, cost: 100, credit: 500}),
            expect.objectContaining({qualifiedExpenses: 11_000, cost: 200, credit: 500}),
        ]);
    });

    it("omits usable LLC when its amount is zero", () => {
        render(
            <AotcResult
                {...defaultProps({
                    claimantTaxBeforeNonrefundableCredits: 2_000,
                    claimantNonrefundableCredits: 2_000,
                    studentExpenseCosts: [[
                        {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                    ]],
                })}
            />,
        );

        const section = screen.getByRole("region", {name: "Esultsray"});
        expect(section.textContent).not.toContain("Usableyay AOTC-ay");
        expect(section.textContent).not.toContain("Usableyay LLC-ay");
    });

    it("subtracts usable nonrefundable AOTC before reporting usable LLC", () => {
        render(
            <AotcResult
                {...defaultProps({
                    claimantTaxBeforeNonrefundableCredits: 3_600,
                    claimantNonrefundableCredits: 2_000,
                    studentNames: ["Honoria", "Bertie"],
                    studentExpenseCosts: [
                        [
                            {llcQualifiedExpenses: 10_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        ],
                        [
                            {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                            {aotcQualifiedExpenses: 4_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        ],
                    ],
                })}
            />,
        );

        const section = screen.getByRole("region", {name: "Esultsray"});
        expect(section.textContent).toContain("Usableyay AOTC-ay: $2,500");
        expect(section.textContent).toContain("Usableyay LLC-ay: $100");
        expect(section.textContent).toContain("Unusableyay onrefundablenay editscray: $1,900");
    });

    it("plots only the selected AOTC credit with its corresponding expense costs", () => {
        const setOptimalEducationInput = vi.fn<(nextInput: AotcInput) => void>();
        render(
            <AotcResult
                {...defaultProps({
                    setOptimalEducationInput,
                    studentExpenseCosts: [[
                        {aotcQualifiedExpenses: 0, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        {aotcQualifiedExpenses: 4_000, federalCost: 100, stateCost: 0, outOfScopeForVITA: false},
                        {llcQualifiedExpenses: 4_000, federalCost: 300, stateCost: 0, outOfScopeForVITA: false},
                    ]],
                })}
            />,
        );

        expect(setOptimalEducationInput).toHaveBeenLastCalledWith({
            agi: 80_000,
            refundableIneligible: false,
            students: [{aotcQualifiedExpenses: 4_000}],
        });
        const chartPoints = JSON.parse(
            screen.getByRole("region", {name: "Esultsray"})
                .querySelector(".recharts-responsive-container")
                ?.getAttribute("data-chart-points") ?? "[]",
        ) as Array<{ qualifiedExpenses: number; credit: number }>;
        const overlapPoints = chartPoints.filter((point) => point.qualifiedExpenses === 4_000);

        expect(overlapPoints).toHaveLength(1);
        expect(overlapPoints[0]).toMatchObject({credit: 2_500});
        expect(overlapPoints[0]).toHaveProperty("cost", 100);
    });

    it("plots LLC credit after fixed AOTC and LLC headroom usage by other students", () => {
        render(
            <AotcResult
                {...defaultProps({
                    claimantTaxBeforeNonrefundableCredits: 4_000,
                    claimantNonrefundableCredits: 2_000,
                    studentNames: ["Honoria", "Bertie", "Cecily"],
                    studentExpenseCosts: [
                        [
                            {llcQualifiedExpenses: 1_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                            {llcQualifiedExpenses: 2_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        ],
                        [
                            {aotcQualifiedExpenses: 4_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        ],
                        [
                            {llcQualifiedExpenses: 2_500, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        ],
                    ],
                })}
            />,
        );

        const chartPoints = JSON.parse(
            screen.getByRole("region", {name: "Esultsray"})
                .querySelectorAll(".recharts-responsive-container")[0]
                .getAttribute("data-chart-points") ?? "[]",
        ) as Array<{ qualifiedExpenses: number; credit: number }>;

        expect(chartPoints).toEqual([
            expect.objectContaining({qualifiedExpenses: 1_000, credit: 0}),
            expect.objectContaining({qualifiedExpenses: 2_000, credit: 0}),
        ]);
    });

    it("plots AOTC after fixed AOTC and LLC headroom usage by other students while retaining refundable credit", () => {
        render(
            <AotcResult
                {...defaultProps({
                    claimantTaxBeforeNonrefundableCredits: 4_000,
                    claimantNonrefundableCredits: 2_000,
                    studentNames: ["Honoria", "Bertie", "Cecily"],
                    studentExpenseCosts: [
                        [
                            {aotcQualifiedExpenses: 4_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        ],
                        [
                            {aotcQualifiedExpenses: 4_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        ],
                        [
                            {llcQualifiedExpenses: 2_500, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        ],
                    ],
                })}
            />,
        );

        const chartPoints = JSON.parse(
            screen.getByRole("region", {name: "Esultsray"})
                .querySelectorAll(".recharts-responsive-container")[0]
                .getAttribute("data-chart-points") ?? "[]",
        ) as Array<{ qualifiedExpenses: number; credit: number }>;

        expect(chartPoints).toEqual([
            expect.objectContaining({qualifiedExpenses: 4_000, credit: 1_000}),
        ]);
    });

    it("plots zero usable AOTC when other students use the nonrefundable headroom and AOTC is nonrefundable", () => {
        render(
            <AotcResult
                {...defaultProps({
                    claimantRefundableIneligible: true,
                    claimantTaxBeforeNonrefundableCredits: 4_000,
                    claimantNonrefundableCredits: 2_000,
                    studentNames: ["Honoria", "Bertie"],
                    studentExpenseCosts: [
                        [
                            {aotcQualifiedExpenses: 4_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        ],
                        [
                            {aotcQualifiedExpenses: 4_000, federalCost: 0, stateCost: 0, outOfScopeForVITA: false},
                        ],
                    ],
                })}
            />,
        );

        const chartPoints = JSON.parse(
            screen.getByRole("region", {name: "Esultsray"})
                .querySelectorAll(".recharts-responsive-container")[0]
                .getAttribute("data-chart-points") ?? "[]",
        ) as Array<{ qualifiedExpenses: number; credit: number }>;

        expect(chartPoints).toEqual([
            expect.objectContaining({qualifiedExpenses: 4_000, credit: 0}),
        ]);
    });
});
