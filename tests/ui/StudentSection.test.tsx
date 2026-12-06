import {afterEach, describe, expect, it, vi} from "vitest";
import {cleanup, fireEvent, render, screen, within} from "@testing-library/react";
import {type StudentExpenseCost} from "../../src/calc/optimizeEducation.js";
import {FederalRules} from "../../src/rules/federal.js";
import {StudentSection} from "../../src/ui/StudentSection.js";
import {getTranslator, Translator} from "../../src/ui/i18n.js";
import {makePigLatinTranslator} from "./pigLatin.js";
import {tryGetTooltipButtonForInput} from "./helpers.js";

const testT: Translator = getTranslator("en-US");

const DEFAULT_PROPS = {
    taxYear: 2026 as const,
    expensesCap: 4_000,
    onExpenseCostsChange: vi.fn(),
    onErrorResultChange: vi.fn(),
};

type CalculatedStudentExpenseCost = Extract<StudentExpenseCost, { federalCost: number; stateCost: number }>;

function assertCalculatedCosts(
    costs: StudentExpenseCost[] | undefined,
): asserts costs is CalculatedStudentExpenseCost[] {
    expect(costs).toBeDefined();
    if (!costs || costs.some((cost) => !("federalCost" in cost) || !("stateCost" in cost))) {
        throw new Error("Expected student expense costs to include tax calculations");
    }
}

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe("StudentSection", () => {
    it("emits default Student {number} name on mount and keeps static heading", () => {
        const onNameChange = vi.fn();

        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={onNameChange}
                t={testT}
            />,
        );

        expect(screen.getByRole("heading", {name: "Student 1"})).toBeInTheDocument();
        expect(onNameChange).toHaveBeenLastCalledWith("Student 1");
        expect(screen.getByLabelText("Name")).toHaveValue("");
    });

    it("emits typed name and reverts to Student {number} when cleared or whitespace-only", () => {
        const onNameChange = vi.fn();

        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={2}
                stayWithinVitaScope={false}
                hidden={false}
                onNameChange={onNameChange}
                t={testT}
            />,
        );

        const input = screen.getByLabelText("Name");
        fireEvent.change(input, {target: {value: "Clara"}});
        expect(onNameChange).toHaveBeenLastCalledWith("Clara");

        fireEvent.change(input, {target: {value: "   "}});
        expect(onNameChange).toHaveBeenLastCalledWith("Student 2");
        expect(screen.getByRole("heading", {name: "Student 2"})).toBeInTheDocument();
    });

    it("hides the section when hidden is true", () => {
        const {container} = render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                stayWithinVitaScope={false}
                hidden={true}
                onNameChange={vi.fn()}
                t={testT}
            />,
        );

        const section = container.querySelector("section");
        expect(section).not.toBeNull();
        expect(section).toHaveAttribute("hidden");
    });

    it("defaults student filing status to single", () => {
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={testT}
            />,
        );

        const select = screen.getByLabelText(testT("filingStatusLabel")) as HTMLSelectElement;
        expect(select).toHaveValue("single");
    });

    it("defaults state of residence to CA when available for taxYear, allows changing, and keeps prior selection across year changes", () => {
        const pig = makePigLatinTranslator();
        const {rerender} = render(
            <StudentSection
                {...DEFAULT_PROPS}
                taxYear={2026}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={pig}
            />,
        );

        const select = screen.getByLabelText(pig("stateOfResidenceLabel")) as HTMLSelectElement;
        expect(select).toHaveValue("CA");
        expect(select).not.toHaveAttribute("aria-invalid", "true");

        const optionLabels = Array.from(select.options)
            .filter((opt) => !opt.hidden)
            .map((opt) => opt.textContent ?? "");
        const expectedSorted = [...optionLabels].sort((a, b) =>
            a.localeCompare(b, pig.getLocale()),
        );
        expect(optionLabels).toEqual(expectedSorted);

        fireEvent.change(select, {target: {value: "TX"}});
        expect(select).toHaveValue("TX");
        expect(select).not.toHaveAttribute("aria-invalid", "true");

        fireEvent.change(select, {target: {value: "CA"}});
        expect(select).toHaveValue("CA");

        rerender(
            <StudentSection
                {...DEFAULT_PROPS}
                taxYear={2027}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={pig}
            />,
        );

        expect(select).toHaveValue("CA");
        expect(select).toHaveAttribute("aria-invalid", "true");
        const hiddenCaOption = select.querySelector('option[value="CA"]');
        expect(hiddenCaOption).toHaveAttribute("disabled");
        expect(hiddenCaOption).toHaveAttribute("hidden");
    });

    it("increases AGI when shifting optional scholarships so incremental cost does not turn negative", () => {
        const onExpenseCostsChange = vi.fn();

        render(
            <StudentSection
                {...DEFAULT_PROPS}
                taxYear={2026}
                expensesCap={4_000}
                onExpenseCostsChange={onExpenseCostsChange}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={testT}
            />,
        );

        fireEvent.change(screen.getByLabelText(testT("agiLabel")), {
            target: {value: "4000"},
        });
        fireEvent.change(
            screen.getByLabelText(testT("studentOptionalAotcExpensesLabel")),
            {target: {value: "1000"}},
        );

        const latestCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as
            | StudentExpenseCost[]
            | undefined;
        assertCalculatedCosts(latestCosts);

        const baselineCost = latestCosts![0].federalCost;
        const shifted1kCost = latestCosts![1000].federalCost;
        expect(shifted1kCost - baselineCost).toBeGreaterThan(0);
    });

    it("hides descendant controls when section hidden is true", () => {
        const {container} = render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={true}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={testT}
            />,
        );

        const section = container.querySelector("section");
        expect(section).toHaveAttribute("hidden");
        expect(
            screen.getByLabelText(testT("studentMinimumTaxableScholarshipsLabel")),
        ).toBeInTheDocument();
        expect(
            screen.getByLabelText(testT("studentMinimumAotcExpensesLabel")),
        ).toBeInTheDocument();
        expect(
            screen.getByLabelText(testT("studentOptionalAotcExpensesLabel")),
        ).toBeInTheDocument();
    });

    it("shows spouse itemizes checkbox only when filing status is mfs and preserves checked state across status toggles", () => {
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={testT}
            />,
        );

        const checkbox = screen.getByLabelText(testT("spouseItemizesDeductionsLabel")) as HTMLInputElement;
        const containerDiv = checkbox.closest("div")!;
        expect(containerDiv).toHaveAttribute("hidden");
        expect(checkbox).not.toBeChecked();

        const filingStatusSelect = screen.getByLabelText(testT("filingStatusLabel"));
        fireEvent.change(filingStatusSelect, {target: {value: "mfs"}});
        expect(containerDiv).not.toHaveAttribute("hidden");

        fireEvent.click(checkbox);
        expect(checkbox).toBeChecked();

        fireEvent.change(filingStatusSelect, {target: {value: "single"}});
        expect(containerDiv).toHaveAttribute("hidden");

        fireEvent.change(filingStatusSelect, {target: {value: "mfs"}});
        expect(containerDiv).not.toHaveAttribute("hidden");
        expect(checkbox).toBeChecked();
    });

    it("applies MFS $0 standard deduction when spouse itemizes, and charitable haircut instead of $0 deduction", () => {
        const onExpenseCostsChange = vi.fn();

        render(
            <StudentSection
                {...DEFAULT_PROPS}
                taxYear={2026}
                expensesCap={4_000}
                onExpenseCostsChange={onExpenseCostsChange}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={testT}
            />,
        );

        const filingStatusSelect = screen.getByLabelText(testT("filingStatusLabel"));
        const checkbox = screen.getByLabelText(testT("spouseItemizesDeductionsLabel"));
        const agiInput = screen.getByLabelText(testT("agiLabel"));
        const cashGiftsInput = screen.getByLabelText(testT("cashGiftsToPublicCharitiesLabel"));
        const optionalScholarshipsInput = screen.getByLabelText(testT("studentOptionalAotcExpensesLabel"));

        // MFS with spouse itemizing and no charitable gifts -> $0 deduction; AGI = 10,000 is all in 10% bracket.
        fireEvent.change(filingStatusSelect, {target: {value: "mfs"}});
        fireEvent.click(checkbox);
        fireEvent.change(agiInput, {target: {value: "10000"}});
        fireEvent.change(optionalScholarshipsInput, {target: {value: "1000"}});

        let latestCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as
            | StudentExpenseCost[]
            | undefined;
        assertCalculatedCosts(latestCosts);
        // Shifting $1,000 increases taxable income from $10,000 to $11,000 (10% bracket -> +$100).
        expect(latestCosts![1000].federalCost - latestCosts![0].federalCost).toBe(100);

        // AGI = 40,000 -> 0.5% charitable floor = 200; cash gifts = 1,000 -> 800 deduction at baseline.
        // At +1,000 shifted scholarship (AGI = 41,000), floor rises to 205 -> 795 deduction, taxable income +1,005 @ 12% = 120.60 -> 121.
        fireEvent.change(agiInput, {target: {value: "40000"}});
        fireEvent.change(cashGiftsInput, {target: {value: "1000"}});

        latestCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as
            | StudentExpenseCost[]
            | undefined;
        assertCalculatedCosts(latestCosts);
        expect(latestCosts![0].federalCost).toBe(4456);
        expect(latestCosts![1000].federalCost).toBe(4577);
        expect(latestCosts![1000].federalCost - latestCosts![0].federalCost).toBe(121);
    });

    it("has no effect from checking spouse itemizes when filing status is changed away from mfs", () => {
        const onExpenseCostsChange = vi.fn();

        render(
            <StudentSection
                {...DEFAULT_PROPS}
                taxYear={2026}
                expensesCap={4_000}
                onExpenseCostsChange={onExpenseCostsChange}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={testT}
            />,
        );

        const filingStatusSelect = screen.getByLabelText(testT("filingStatusLabel"));
        const checkbox = screen.getByLabelText(testT("spouseItemizesDeductionsLabel"));
        const agiInput = screen.getByLabelText(testT("agiLabel"));
        const optionalScholarshipsInput = screen.getByLabelText(testT("studentOptionalAotcExpensesLabel"));

        // With MFS + spouse itemizes at AGI = 15,000, deduction is $0:
        // baseline taxable = 15,000 -> 12,400 @ 10% + 2,600 @ 12% = 1,240 + 312 = 1,552;
        // shifted +1,000 -> 16,000 taxable -> 1,552 + 120 = 1,672.
        fireEvent.change(filingStatusSelect, {target: {value: "mfs"}});
        fireEvent.click(checkbox);
        fireEvent.change(agiInput, {target: {value: "15000"}});
        fireEvent.change(optionalScholarshipsInput, {target: {value: "1000"}});

        const mfsCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as
            | StudentExpenseCost[]
            | undefined;
        assertCalculatedCosts(mfsCosts);
        expect(mfsCosts![0].federalCost).toBe(1552);
        expect(mfsCosts![1000].federalCost).toBe(1672);

        // Switch away from MFS to Single while checkbox remains checked:
        // at i = 0, dependent standard deduction is max($1,350, $0 + $450) = $1,350 -> taxable = $13,650 -> $1,390;
        // at i = 1000, $1,000 taxable scholarship lifts dependent standard deduction to $1,450 -> taxable = $14,550 -> $1,498.
        fireEvent.change(filingStatusSelect, {target: {value: "single"}});

        const singleCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as
            | StudentExpenseCost[]
            | undefined;
        assertCalculatedCosts(singleCosts);
        expect(singleCosts![0].federalCost).toBe(1390);
        expect(singleCosts![1000].federalCost).toBe(1498);
    });


    it("computes taxes using both cash gifts to public charities and other charitable contributions", () => {
        const onExpenseCostsChange = vi.fn();

        render(
            <StudentSection
                {...DEFAULT_PROPS}
                taxYear={2026}
                expensesCap={4_000}
                onExpenseCostsChange={onExpenseCostsChange}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={testT}
            />,
        );

        const filingStatusSelect = screen.getByLabelText(testT("filingStatusLabel"));
        const checkbox = screen.getByLabelText(testT("spouseItemizesDeductionsLabel"));
        const agiInput = screen.getByLabelText(testT("agiLabel"));
        const cashGiftsInput = screen.getByLabelText(testT("cashGiftsToPublicCharitiesLabel"));
        const otherGiftsInput = screen.getByLabelText(testT("otherCharitableContributionsLabel"));
        const optionalScholarshipsInput = screen.getByLabelText(testT("studentOptionalAotcExpensesLabel"));

        // Use MFS + spouse itemizes so itemized charitable deductions apply directly.
        // AGI = 20,000 -> 0.5% floor = 100.
        // Cash gifts = 600 + Other charitable = 500 -> total 1,100; after 100 floor -> 1,000 deduction.
        // Baseline taxable = 19,000 -> 12,400 @ 10% + 6,600 @ 12% = 1,240 + 792 = 2,032.
        // Shifted +1,000 -> AGI = 21,000, floor = 105 -> deduction = 995, taxable = 20,005 -> 1,240 + 912.60 = 2,152.60 -> 2,153.
        fireEvent.change(filingStatusSelect, {target: {value: "mfs"}});
        fireEvent.click(checkbox);
        fireEvent.change(agiInput, {target: {value: "20000"}});
        fireEvent.change(cashGiftsInput, {target: {value: "600"}});
        fireEvent.change(otherGiftsInput, {target: {value: "500"}});
        fireEvent.change(optionalScholarshipsInput, {target: {value: "1000"}});

        const latestCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as
            | StudentExpenseCost[]
            | undefined;
        assertCalculatedCosts(latestCosts);
        expect(latestCosts![0].federalCost).toBe(2032);
        expect(latestCosts![1000].federalCost).toBe(2153);
    });

    it("emits an empty expense cost array when AGI is cleared after being set", () => {
        const onExpenseCostsChange = vi.fn();

        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={testT}
            />,
        );

        const agiInput = screen.getByLabelText(testT("agiLabel"));
        fireEvent.change(agiInput, {target: {value: "25000"}});
        expect((onExpenseCostsChange.mock.calls.at(-1)?.[0] as unknown[]).length).toBeGreaterThan(0);

        fireEvent.change(agiInput, {target: {value: ""}});
        expect(onExpenseCostsChange).toHaveBeenLastCalledWith([]);
    });

    it("caps generated expense cost points at expensesCap even when optional scholarships are higher", () => {
        const onExpenseCostsChange = vi.fn();

        render(
            <StudentSection
                {...DEFAULT_PROPS}
                expensesCap={250}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={testT}
            />,
        );

        fireEvent.change(screen.getByLabelText(testT("agiLabel")), {target: {value: "20000"}});
        fireEvent.change(
            screen.getByLabelText(testT("studentOptionalAotcExpensesLabel")),
            {target: {value: "1000"}},
        );

        const latestCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as
            | StudentExpenseCost[]
            | undefined;
        expect(latestCosts).toHaveLength(251);
        expect(latestCosts!.at(-1)?.aotcQualifiedExpenses).toBe(250);
    });

    it("passes medicalExpenses, salt, and otherItemizedExpenses into tax calculations when itemizing", () => {
        const onExpenseCostsChange = vi.fn();

        render(
            <StudentSection
                {...DEFAULT_PROPS}
                taxYear={2026}
                expensesCap={4_000}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={testT}
            />,
        );

        fireEvent.change(screen.getByLabelText(testT("filingStatusLabel")), {target: {value: "mfs"}});
        fireEvent.click(screen.getByLabelText(testT("spouseItemizesDeductionsLabel")));
        fireEvent.change(screen.getByLabelText(testT("agiLabel")), {target: {value: "20000"}});
        fireEvent.change(
            screen.getByLabelText(testT("studentOptionalAotcExpensesLabel")),
            {target: {value: "1000"}},
        );

        const baselineNoItemized = onExpenseCostsChange.mock.calls.at(-1)?.[0] as
            | StudentExpenseCost[]
            | undefined;
        assertCalculatedCosts(baselineNoItemized);

        // Add pre-floor medical expenses (7.5% of $20,000 = $1,500 floor; $3,500 -> $2,000 deduction),
        // SALT ($2,000), and interest/casualty/other itemized expenses ($1,500), lowering tax below baseline.
        fireEvent.change(screen.getByLabelText(testT("medicalExpensesLabel")), {target: {value: "3500"}});
        fireEvent.change(screen.getByLabelText(testT("saltLabel")), {target: {value: "2000"}});
        fireEvent.change(screen.getByLabelText(testT("otherItemizedExpensesLabel")), {target: {value: "1500"}});

        const withItemized = onExpenseCostsChange.mock.calls.at(-1)?.[0] as
            | StudentExpenseCost[]
            | undefined;
        assertCalculatedCosts(withItemized);
        expect(withItemized![0].federalCost).toBeLessThan(baselineNoItemized![0].federalCost);
        expect(withItemized![1000].federalCost).toBeGreaterThan(withItemized![0].federalCost);
    });

    it("shows Kiddie Tax fields only when subject to Kiddie Tax and hides them when stayWithinVitaScope is true", () => {
        const pig = makePigLatinTranslator();
        const {rerender} = render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={pig}
            />,
        );

        const parentStatusSelect = screen.getByLabelText(
            "Ilingfay atusstay ofyay Ormfay 8615 (Iddiekay Axtay) applicableyay arentpay",
        );
        const parentTiInput = screen.getByLabelText(
            "Axabletay incomeyay ofyay Ormfay 8615 (Iddiekay Axtay) applicableyay arentpay",
        );
        const parentLtcgInput = screen.getByLabelText(
            "Onglay-ermtay apitalcay ainsgay ofyay Ormfay 8615 (Iddiekay Axtay) applicableyay arentpay",
        );
        const directDeductionsInput = screen.getByLabelText(
            "Irectlyday-onnectedcay itemizedyay eductionsday orfay Ormfay 8615 (Iddiekay Axtay)",
        );

        const livingParentCheckbox = screen.getByLabelText(
            "Atyay eastlay oneyay aturalnay oryay adoptiveyay arentpay isyay ivinglay atyay endyay ofyay axtay yearyay",
        ) as HTMLInputElement;

        // Defaults to single, 19-23 enrolled, living parent checked -> subject to Kiddie Tax initially.
        expect(parentStatusSelect.closest("div")).toBeVisible();
        expect(parentTiInput.closest("div")).toBeVisible();
        expect(parentLtcgInput.closest("div")).toBeVisible();
        expect(directDeductionsInput.closest("div")).toBeVisible();

        // Unchecking living parent turns Kiddie Tax off -> fields hide.
        fireEvent.click(livingParentCheckbox);
        expect(parentStatusSelect.closest("div")).not.toBeVisible();
        expect(parentTiInput.closest("div")).not.toBeVisible();
        expect(parentLtcgInput.closest("div")).not.toBeVisible();
        expect(directDeductionsInput.closest("div")).not.toBeVisible();

        // Re-checking living parent turns Kiddie Tax back on -> fields show.
        fireEvent.click(livingParentCheckbox);
        expect(parentStatusSelect.closest("div")).toBeVisible();
        expect(parentTiInput.closest("div")).toBeVisible();
        expect(parentLtcgInput.closest("div")).toBeVisible();
        expect(directDeductionsInput.closest("div")).toBeVisible();

        // Enabling VITA scope hides Kiddie Tax fields even when subject to Kiddie Tax.
        rerender(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={true}
                onNameChange={vi.fn()}
                t={pig}
            />,
        );

        expect(parentStatusSelect.closest("div")).not.toBeVisible();
        expect(parentTiInput.closest("div")).not.toBeVisible();
        expect(parentLtcgInput.closest("div")).not.toBeVisible();
        expect(directDeductionsInput.closest("div")).not.toBeVisible();
    });

    it("defaults parent filing status to mfj", () => {
        const pig = makePigLatinTranslator();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={pig}
            />,
        );

        const select = screen.getByLabelText(
            "Ilingfay atusstay ofyay Ormfay 8615 (Iddiekay Axtay) applicableyay arentpay",
        ) as HTMLSelectElement;
        expect(select).toHaveValue("mfj");
    });

    it("passes Kiddie Tax parent inputs and directly-connected itemized deductions into tax calculations", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();

        render(
            <StudentSection
                {...DEFAULT_PROPS}
                taxYear={2026}
                expensesCap={4_000}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        const ageGroup = screen.getByRole("group", {
            name: "Ageyay atyay endyay ofyay axtay yearyay",
        });
        fireEvent.click(within(ageGroup).getByRole("radio", {name: "0-17"}));
        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "10000"}});
        fireEvent.change(screen.getByLabelText("Onglay-ermtay apitalcay ainsgay"), {
            target: {value: "8000"},
        });
        fireEvent.change(
            screen.getByLabelText("Axtay-eefray olarshipsschay iftableshay otay AOTC-ay-ualifiedqay expensesyay"),
            {target: {value: "1000"}},
        );

        const baselineCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as
            | StudentExpenseCost[]
            | undefined;
        expect(baselineCosts).toBeDefined();

        fireEvent.change(
            screen.getByLabelText(
                "Ilingfay atusstay ofyay Ormfay 8615 (Iddiekay Axtay) applicableyay arentpay",
            ),
            {target: {value: "single"}},
        );
        fireEvent.change(
            screen.getByLabelText(
                "Axabletay incomeyay ofyay Ormfay 8615 (Iddiekay Axtay) applicableyay arentpay",
            ),
            {target: {value: "250000"}},
        );
        fireEvent.change(
            screen.getByLabelText(
                "Onglay-ermtay apitalcay ainsgay ofyay Ormfay 8615 (Iddiekay Axtay) applicableyay arentpay",
            ),
            {target: {value: "50000"}},
        );
        fireEvent.change(
            screen.getByLabelText(
                "Irectlyday-onnectedcay itemizedyay eductionsday orfay Ormfay 8615 (Iddiekay Axtay)",
            ),
            {target: {value: "500"}},
        );

        const updatedCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as
            | StudentExpenseCost[]
            | undefined;
        expect(updatedCosts).toBeDefined();
        expect(updatedCosts).not.toEqual(baselineCosts);
    });

    it("reports an error result when the selected state has no rules for the tax year", () => {
        const pig = makePigLatinTranslator();
        const onErrorResultChange = vi.fn();
        const props = {
            ...DEFAULT_PROPS,
            studentNumber: 1,
            hidden: false,
            stayWithinVitaScope: false,
            onNameChange: vi.fn(),
            onErrorResultChange,
            t: pig,
        };

        const {rerender} = render(<StudentSection {...props}/>);
        rerender(<StudentSection {...props} taxYear={2027}/>);

        expect(onErrorResultChange).toHaveBeenLastCalledWith({
            messageKey: "studentTaxRulesUnavailable",
            vars: {},
        });
        expect(onErrorResultChange).toHaveBeenCalledTimes(1);

        const replacementCallback = vi.fn();
        rerender(
            <StudentSection
                {...props}
                taxYear={2027}
                onErrorResultChange={replacementCallback}
            />,
        );
        expect(replacementCallback).not.toHaveBeenCalled();
        expect(onErrorResultChange).toHaveBeenCalledTimes(1);

        rerender(<StudentSection {...props} taxYear={2026}/>);
        expect(onErrorResultChange).toHaveBeenLastCalledWith(undefined);
        expect(onErrorResultChange).toHaveBeenCalledTimes(2);
    });

    it("calculates federal and state costs using state AGI adjustments", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();

        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "50000"}});
        fireEvent.change(screen.getByRole("textbox", {name: "Atestay AGI-ay additionsyay"}), {
            target: {value: "2000"},
        });
        fireEvent.change(screen.getByRole("textbox", {name: "Atestay AGI-ay ubtractionssay"}), {
            target: {value: "500"},
        });

        const latestCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as
            | Array<{ federalCost: number; stateCost: number }>
            | undefined;
        expect(latestCosts).toBeDefined();
        expect(latestCosts![0]).toMatchObject({federalCost: 5590, stateCost: 1494});
    });

    it("applies the student's blindness standard-deduction addition to federal taxes", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "50000"}});
        const blindCheckbox = screen.getByLabelText("Indblay");
        const baselineCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(baselineCosts);
        const baselineFederalCost = baselineCosts[0].federalCost;
        const baselineStateCost = baselineCosts[0].stateCost;

        fireEvent.click(blindCheckbox);

        const blindCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(blindCosts);
        expect(blindCheckbox).toBeChecked();
        expect(blindCosts[0].federalCost).toBeLessThan(baselineFederalCost);
        expect(blindCosts[0].stateCost).toBe(baselineStateCost);
    });

    it("places the base AOTC cost in the first slot", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                llcRules={FederalRules[2026]?.single?.llc}
                t={pig}
            />,
        );

        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "50000"}});
        fireEvent.change(screen.getByLabelText("AOTC-ay-ualifiedqay educationyay expensesyay"), {
            target: {value: "1000"},
        });
        fireEvent.change(screen.getByLabelText("LLC-ay-ualifiedqay educationyay expensesyay"), {
            target: {value: "1000"},
        });

        const costs = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(costs);
        expect(costs).toHaveLength(2);
        expect(costs[0]).toMatchObject({
            aotcQualifiedExpenses: 1000,
        });
        expect(costs[1]).toMatchObject({llcQualifiedExpenses: 1000});
        expect(costs[1]).not.toHaveProperty("aotcQualifiedExpenses");
    });

    it("includes the first out-of-scope LLC expense point when staying within VITA scope", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={true}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                llcRules={FederalRules[2026]?.single?.llc}
                t={pig}
            />,
        );

        fireEvent.click(screen.getByLabelText("Eligibleyay orfay AOTC-ay"));
        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "0"}});
        fireEvent.change(
            screen.getByLabelText("LLC-ay-ualifiedqay educationyay expensesyay"),
            {target: {value: "1000"}},
        );
        fireEvent.change(
            screen.getByLabelText("Axtay-eefray olarshipsschay iftableshay otay LLC-ay-ualifiedqay expensesyay"),
            {target: {value: "4000"}},
        );

        const costs = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(costs);
        const llcCosts = costs.filter((cost) => cost.llcQualifiedExpenses !== undefined);
        expect(llcCosts.length).toBeGreaterThan(1);
        expect(llcCosts[0]).toMatchObject({llcQualifiedExpenses: 1000, outOfScopeForVITA: false});
        expect(llcCosts.filter((cost) => cost.outOfScopeForVITA)).toHaveLength(1);
        expect(llcCosts.at(-1)).toMatchObject({outOfScopeForVITA: true});
        expect(llcCosts.slice(0, -1).every((cost) => !cost.outOfScopeForVITA)).toBe(true);
        expect(llcCosts.map((cost) => cost.llcQualifiedExpenses)).toEqual(
            Array.from({length: llcCosts.length}, (_, index) => 1000 + index),
        );
        expect(llcCosts.every((cost) => !("aotcQualifiedExpenses" in cost))).toBe(true);
    });

    it("keeps only the base LLC point when its base return is out of VITA scope", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={true}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                llcRules={FederalRules[2026]?.single?.llc}
                t={pig}
            />,
        );

        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "3000"}});
        fireEvent.change(screen.getByLabelText("AOTC-ay-ualifiedqay educationyay expensesyay"), {
            target: {value: "1000"},
        });
        fireEvent.change(
            screen.getByLabelText("LLC-ay-ualifiedqay educationyay expensesyay"),
            {target: {value: "1000"}},
        );
        fireEvent.change(
            screen.getByLabelText("Axtay-eefray olarshipsschay iftableshay otay LLC-ay-ualifiedqay expensesyay"),
            {target: {value: "1000"}},
        );

        const costs = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(costs);
        expect(costs).toHaveLength(2);
        expect(costs[0]).toMatchObject({aotcQualifiedExpenses: 1000, outOfScopeForVITA: true});
        expect(costs[1]).toMatchObject({llcQualifiedExpenses: 1000, outOfScopeForVITA: true});
        expect(costs[1]).not.toHaveProperty("aotcQualifiedExpenses");
    });

    it("emits only LLC cost entries when the student is not AOTC-eligible", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                llcRules={FederalRules[2026]?.single?.llc}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        fireEvent.click(screen.getByLabelText("Eligibleyay orfay AOTC-ay"));
        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "50000"}});
        fireEvent.change(screen.getByLabelText("LLC-ay-ualifiedqay educationyay expensesyay"), {
            target: {value: "1000"},
        });
        fireEvent.change(
            screen.getByLabelText("Axtay-eefray olarshipsschay iftableshay otay LLC-ay-ualifiedqay expensesyay"),
            {target: {value: "2"}},
        );

        const costs = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(costs);
        expect(costs).toHaveLength(3);

        const llcCosts = costs.filter((cost) => cost.llcQualifiedExpenses !== undefined);
        expect(llcCosts.map((cost) => cost.llcQualifiedExpenses)).toEqual([1000, 1001, 1002]);
        expect(llcCosts.every((cost) => !("aotcQualifiedExpenses" in cost))).toBe(true);
    });

});

type NumericLineFieldSpec = {
    lineKey: string;
    pigLatinLabel: string;
    pigLatinTooltip?: string;
    required?: boolean;
    allowNegative?: boolean;
};

const NUMERIC_LINE_FIELDS: readonly NumericLineFieldSpec[] = [
    {
        lineKey: "agi",
        pigLatinLabel: "AGI-ay",
        pigLatinTooltip: "Ormfay 1040 inelay",
        required: true,
    },
    {
        lineKey: "earnedIncome",
        pigLatinLabel: "Earnedyay incomeyay (excludingyay olarshipsschay otnay eportedray onyay Way-2)",
        pigLatinTooltip: "Asyay efinedday ybay ethay Andardstay Eductionday Orksheetway orfay Ependentsday, utbay excludingyay olarshipsschay otnay eportedray onyay Way-2",
    },
    {
        lineKey: "ltcg",
        pigLatinLabel: "Onglay-ermtay apitalcay ainsgay",
        pigLatinTooltip: "Ormfay 1040 inelay 7a",
        allowNegative: true,
    },
    {
        lineKey: "studentMinimumTaxableScholarships",
        pigLatinLabel: "Axabletay olarshipsschay otnay eportedray onyay Way-2",
        pigLatinTooltip: "Alreadyyay-axabletay olarshipschay incomeyay, excludingyay atthay eportedray onyay Way-2, eforebay iftingshay anyyay axtay-eefray olarshipsschay",
    },
    {
        lineKey: "studentMinimumAotcExpenses",
        pigLatinLabel: "AOTC-ay-ualifiedqay educationyay expensesyay",
        pigLatinTooltip: "Otnay overedcay ybay axtay-eefray olarshipsschay eforebay iftingshay anyyay axtay-eefray olarshipsschay",
    },
    {
        lineKey: "studentOptionalAotcExpenses",
        pigLatinLabel: "Axtay-eefray olarshipsschay iftableshay otay AOTC-ay-ualifiedqay expensesyay",
        pigLatinTooltip: "Aximummay axtay-eefray olarshipsschay ichwhay ancay ebay appliedyay otay AOTC-ay-ualifiedqay educationyay expensesyay",
    },
    {
        lineKey: "cashGiftsToPublicCharities",
        pigLatinLabel: "Ashcay iftsgay otay ublicpay aritieschay",
    },
    {
        lineKey: "otherCharitableContributions",
        pigLatinLabel: "Otheryay aritablechay ontributionscay",
    },
    {
        lineKey: "medicalExpenses",
        pigLatinLabel: "Edicalmay andyay entalday expensesyay",
        pigLatinTooltip: "Eduleschay A inelay 1",
    },
    {
        lineKey: "salt",
        pigLatinLabel: "Atestay andyay ocallay axestay",
        pigLatinTooltip: "Eduleschay A inelay 5d",
    },
    {
        lineKey: "otherItemizedExpenses",
        pigLatinLabel: "Interestyay, asualtycay osseslay, andyay otheryay itemizedyay eductionsday",
        pigLatinTooltip: "Eduleschay A inelay 10 + Eduleschay A inelay 15 + Eduleschay A inelay 16",
    },
    {
        lineKey: "studentParentTaxableIncome",
        pigLatinLabel: "Axabletay incomeyay ofyay Ormfay 8615 (Iddiekay Axtay) applicableyay arentpay",
        pigLatinTooltip: "Ormfay 8615 inelay 6",
        required: true,
    },
    {
        lineKey: "studentParentLtcg",
        pigLatinLabel: "Onglay-ermtay apitalcay ainsgay ofyay Ormfay 8615 (Iddiekay Axtay) applicableyay arentpay",
        pigLatinTooltip: "Ormfay 1040 inelay 7a",
        allowNegative: true,
    },
    {
        lineKey: "studentDirectlyConnectedItemizedDeductions",
        pigLatinLabel: "Irectlyday-onnectedcay itemizedyay eductionsday orfay Ormfay 8615 (Iddiekay Axtay)",
        pigLatinTooltip: "Eesay instructionsyay orfay Ormfay 8615. Esethay areyay otnay ommoncay.",
    },
];

describe("StudentSection numeric line fields", () => {
    it.each(NUMERIC_LINE_FIELDS)(
        "renders $lineKey with required=$required and localized label/tooltip",
        ({lineKey, pigLatinLabel, pigLatinTooltip, required = false}) => {
            const pig = makePigLatinTranslator();
            const labelKey = `${lineKey}Label` as Parameters<Translator>[0];
            const {container} = render(
                <StudentSection
                    {...DEFAULT_PROPS}
                    studentNumber={1}
                    hidden={false}
                    stayWithinVitaScope={false}
                    onNameChange={vi.fn()}
                    t={pig}
                />,
            );

            const input = screen.getByLabelText(pigLatinLabel);
            expect(input).toBeInTheDocument();
            expect(pig(labelKey)).toBe(pigLatinLabel);

            const row = input.closest("div")!;
            const asterisk = row.querySelector(".required-indicator");
            if (required) {
                expect(asterisk).not.toBeNull();
                expect(asterisk).toHaveTextContent("*");
                expect(asterisk).toHaveAttribute("aria-hidden", "true");
            } else {
                expect(asterisk).toBeNull();
            }

            const triggerLabel = pig("helpTooltipDefaultTriggerLabel");
            const tooltipButton = tryGetTooltipButtonForInput(container, input, triggerLabel);

            if (pigLatinTooltip) {
                if (tooltipButton === undefined) {
                    throw new Error(`Missing tooltip button "${triggerLabel}" within surrounding div`);
                }
                fireEvent.focus(tooltipButton);
                const tooltip = screen.getByRole("tooltip");
                expect(tooltip).toHaveTextContent(pigLatinTooltip);
            } else {
                expect(tooltipButton).toBeUndefined();
            }
        },
    );

    it.each(NUMERIC_LINE_FIELDS)(
        "validates $lineKey on blur (required=$required) and formats values (allowNegative=$allowNegative)",
        ({lineKey, required = false, allowNegative = false}) => {
            const labelKey = `${lineKey}Label` as Parameters<Translator>[0];
            render(
                <StudentSection
                    {...DEFAULT_PROPS}
                    studentNumber={1}
                    hidden={false}
                    stayWithinVitaScope={false}
                    onNameChange={vi.fn()}
                    t={testT}
                />,
            );

            const input = screen.getByLabelText(testT(labelKey));
            expect(input).toHaveValue("");
            expect(input).not.toHaveAttribute("aria-invalid", "true");
            expect(screen.queryByRole("alert")).toBeNull();

            fireEvent.blur(input);
            if (required) {
                expect(input).toHaveAttribute("aria-invalid", "true");
                expect(screen.getByRole("alert")).toHaveTextContent(testT("valueIsRequired"));
            } else {
                expect(input).not.toHaveAttribute("aria-invalid", "true");
                expect(screen.queryByRole("alert")).toBeNull();
            }

            fireEvent.change(input, {target: {value: "4200"}});
            expect(input).toHaveValue("4,200");
            expect(input).not.toHaveAttribute("aria-invalid", "true");
            expect(screen.queryByRole("alert")).toBeNull();

            if (allowNegative) {
                fireEvent.change(input, {target: {value: "-1500"}});
                expect(input).toHaveValue("-1,500");
            }
        },
    );

    it.each(NUMERIC_LINE_FIELDS)(
        "defaults $lineKey to empty and updates independently of other numeric line fields",
        ({lineKey}) => {
            const labelKey = `${lineKey}Label` as Parameters<Translator>[0];
            render(
                <StudentSection
                    {...DEFAULT_PROPS}
                    studentNumber={1}
                    hidden={false}
                    stayWithinVitaScope={false}
                    onNameChange={vi.fn()}
                    t={testT}
                />,
            );

            const targetInput = screen.getByLabelText(testT(labelKey));
            const otherInputs = NUMERIC_LINE_FIELDS
                .filter((field) => field.lineKey !== lineKey)
                .map((field) =>
                    screen.getByLabelText(
                        testT(`${field.lineKey}Label` as Parameters<Translator>[0]),
                    ),
                );

            expect(targetInput).toHaveValue("");
            otherInputs.forEach((input) => {
                expect(input).toHaveValue("");
            });

            fireEvent.change(targetInput, {target: {value: "2500"}});
            expect(targetInput).toHaveValue("2,500");
            otherInputs.forEach((input) => {
                expect(input).toHaveValue("");
            });

            fireEvent.change(targetInput, {target: {value: ""}});
            expect(targetInput).toHaveValue("");
            otherInputs.forEach((input) => {
                expect(input).toHaveValue("");
            });
        },
    );

    it("shows state AGI adjustments for taxable states and hides them for no-tax states", () => {
        const pig = makePigLatinTranslator();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={pig}
            />,
        );

        const additions = screen.getByRole("textbox", {name: "Atestay AGI-ay additionsyay"});
        const subtractions = screen.getByRole("textbox", {name: "Atestay AGI-ay ubtractionssay"});
        fireEvent.change(additions, {target: {value: "2000"}});
        fireEvent.change(subtractions, {target: {value: "500"}});
        expect(additions).toHaveValue("2,000");
        expect(subtractions).toHaveValue("500");

        fireEvent.change(screen.getByLabelText(pig("stateOfResidenceLabel")), {
            target: {value: "TX"},
        });

        expect(screen.queryByRole("textbox", {name: "Atestay AGI-ay additionsyay"})).not.toBeInTheDocument();
        expect(screen.queryByRole("textbox", {name: "Atestay AGI-ay ubtractionssay"})).not.toBeInTheDocument();
    });

    it("uses no-tax rules when the selected state has no filing-status rules for the tax year", () => {
        const pig = makePigLatinTranslator();
        const props = {
            studentNumber: 1,
            hidden: false,
            stayWithinVitaScope: false,
            onNameChange: vi.fn(),
            onExpenseCostsChange: vi.fn(),
            onErrorResultChange: vi.fn(),
            t: pig,
        };
        const {rerender} = render(<StudentSection {...props} taxYear={2026} expensesCap={4_000}/>);

        expect(screen.getByRole("textbox", {name: "Atestay AGI-ay additionsyay"})).toBeInTheDocument();

        rerender(<StudentSection {...props} taxYear={2027} expensesCap={4_000}/>);

        expect(screen.queryByRole("textbox", {name: "Atestay AGI-ay additionsyay"})).not.toBeInTheDocument();
        expect(screen.queryByRole("textbox", {name: "Atestay AGI-ay ubtractionssay"})).not.toBeInTheDocument();
    });

    it("shows state AGI adjustment tooltips for California line references", () => {
        const pig = makePigLatinTranslator();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={pig}
            />,
        );

        fireEvent.change(screen.getByLabelText(pig("stateOfResidenceLabel")), {
            target: {value: "CA"},
        });

        const additions = screen.getByRole("textbox", {name: "Atestay AGI-ay additionsyay"});
        const additionsContainer = additions.parentElement!.parentElement!;
        fireEvent.focus(within(additionsContainer).getByRole("button"));
        expect(within(additionsContainer).getByRole("tooltip")).toHaveTextContent("Ormfay 540 inelay 16");

        const subtractions = screen.getByRole("textbox", {name: "Atestay AGI-ay ubtractionssay"});
        const subtractionsContainer = subtractions.parentElement!.parentElement!;
        fireEvent.focus(within(subtractionsContainer).getByRole("button"));
        expect(within(subtractionsContainer).getByRole("tooltip")).toHaveTextContent(
            "Ormfay 540 inelay 14;Ormfay 540A inelay 14g",
        );
    });

    it("does not calculate shifted expense costs above the AOTC cap but always calculates base expenses", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                expensesCap={4_000}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "20000"}});
        fireEvent.change(screen.getByLabelText("AOTC-ay-ualifiedqay educationyay expensesyay"), {
            target: {value: "3500"},
        });
        fireEvent.change(screen.getByLabelText("Axtay-eefray olarshipsschay iftableshay otay AOTC-ay-ualifiedqay expensesyay"), {
            target: {value: "1000"},
        });

        const cappedCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[];
        expect(cappedCosts).toHaveLength(501);
        expect(cappedCosts[0].aotcQualifiedExpenses).toBe(3_500);
        expect(cappedCosts[1].aotcQualifiedExpenses).toBe(3_501);
        expect(cappedCosts.at(-1)?.aotcQualifiedExpenses).toBe(4_000);

        fireEvent.change(screen.getByLabelText("AOTC-ay-ualifiedqay educationyay expensesyay"), {
            target: {value: "4500"},
        });
        const baseCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[];
        expect(baseCosts).toHaveLength(1);
        expect(baseCosts[0].aotcQualifiedExpenses).toBe(4_500);
    });

    it("applies California state medical expense additions and shows the HSA reimbursement details only when enabled", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        const medicalExpenseAdditions = screen.getByRole("textbox", {
            name: "Atestay additionsyay orfay edicalmay expensesyay",
        });
        const medicalExpenseAdditionsContainer = medicalExpenseAdditions.parentElement!.parentElement!;
        fireEvent.focus(within(medicalExpenseAdditionsContainer).getByRole("button"));
        expect(within(medicalExpenseAdditionsContainer).getByRole("tooltip")).toHaveTextContent(
            "Ederalfay-axtay-eefray HSA-ay isbursementsday usedyay otay eimburseray ayay ualifiedqay edicalmay expenseyay aidpay uringday ethay amesay axtay yearyay",
        );

        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "50000"}});
        const baselineCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(baselineCosts);

        fireEvent.change(medicalExpenseAdditions, {target: {value: "20000"}});
        const adjustedCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(adjustedCosts);
        expect(adjustedCosts[0].federalCost).toBe(baselineCosts[0].federalCost);
        expect(adjustedCosts[0].stateCost).toBeLessThan(baselineCosts[0].stateCost);

        fireEvent.change(screen.getByLabelText("Atestay ofyay esidenceray"), {
            target: {value: "TX"},
        });
        expect(
            screen.queryByRole("textbox", {name: "Atestay additionsyay orfay edicalmay expensesyay"}),
        ).not.toBeInTheDocument();
    });

    it("applies California state miscellaneous expenses only to state taxes", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        const miscellaneousExpenses = screen.getByRole("textbox", {
            name: "Atestay iscellaneousmay expensesyay",
        });
        const miscellaneousExpensesContainer = miscellaneousExpenses.parentElement!.parentElement!;
        fireEvent.focus(within(miscellaneousExpensesContainer).getByRole("button"));
        expect(within(miscellaneousExpensesContainer).getByRole("tooltip")).toHaveTextContent(
            "Eduleschay CA (540), Artpay II, inelay 22",
        );

        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "50000"}});
        const baselineCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(baselineCosts);

        fireEvent.change(miscellaneousExpenses, {target: {value: "20000"}});
        const adjustedCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(adjustedCosts);
        expect(adjustedCosts[0].federalCost).toBe(baselineCosts[0].federalCost);
        expect(adjustedCosts[0].stateCost).toBeLessThan(baselineCosts[0].stateCost);

        fireEvent.change(screen.getByLabelText("Atestay ofyay esidenceray"), {
            target: {value: "TX"},
        });
        expect(
            screen.queryByRole("textbox", {name: "Atestay iscellaneousmay expensesyay"}),
        ).not.toBeInTheDocument();
    });

    it("applies California state and local tax subtractions only to state taxes", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        const stateAndLocalTaxSubtractions = screen.getByRole("textbox", {
            name: "Atestay ubtractionssay orfay atestay andyay ocallay axestay",
        });
        const subtractionsContainer = stateAndLocalTaxSubtractions.parentElement!.parentElement!;
        fireEvent.focus(within(subtractionsContainer).getByRole("button"));
        expect(within(subtractionsContainer).getByRole("tooltip")).toHaveTextContent(
            "Eduleschay CA (540), Artpay II, inelay 5a, olumncay B",
        );

        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "50000"}});
        fireEvent.change(screen.getByLabelText("Atestay andyay ocallay axestay"), {
            target: {value: "25000"},
        });
        const baselineCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(baselineCosts);

        fireEvent.change(stateAndLocalTaxSubtractions, {target: {value: "5000"}});
        const adjustedCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(adjustedCosts);
        expect(adjustedCosts[0].federalCost).toBe(baselineCosts[0].federalCost);
        expect(adjustedCosts[0].stateCost).toBeGreaterThan(baselineCosts[0].stateCost);

        fireEvent.change(screen.getByLabelText("Atestay ofyay esidenceray"), {
            target: {value: "TX"},
        });
        expect(
            screen.queryByRole("textbox", {
                name: "Atestay ubtractionssay orfay atestay andyay ocallay axestay",
            }),
        ).not.toBeInTheDocument();
    });

    it("applies California other itemized deduction additions and subtractions only to state taxes", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        const additions = screen.getByRole("textbox", {
            name: "Atestay additionsyay orfay interestyay, asualtycay osseslay, andyay otheryay itemizedyay eductionsday",
        });
        const subtractions = screen.getByRole("textbox", {
            name: "Atestay ubtractionssay orfay interestyay, asualtycay osseslay, andyay otheryay itemizedyay eductionsday",
        });
        const expectedLineRefs =
            "Eduleschay CA (540), Artpay II, inelay 10, olumncay C + " +
            "Eduleschay CA (540), Artpay II, inelay 15, olumncay C + " +
            "Eduleschay CA (540), Artpay II, inelay 16, olumncay C";
        const additionsContainer = additions.parentElement!.parentElement!;
        fireEvent.focus(within(additionsContainer).getByRole("button"));
        expect(within(additionsContainer).getByRole("tooltip")).toHaveTextContent(expectedLineRefs);

        const expectedSubtractionLineRefs =
            "Eduleschay CA (540), Artpay II, inelay 10, olumncay B + " +
            "Eduleschay CA (540), Artpay II, inelay 15, olumncay B + " +
            "Eduleschay CA (540), Artpay II, inelay 16, olumncay B";
        const subtractionsContainer = subtractions.parentElement!.parentElement!;
        fireEvent.focus(within(subtractionsContainer).getByRole("button"));
        expect(within(subtractionsContainer).getByRole("tooltip")).toHaveTextContent(expectedSubtractionLineRefs);

        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "50000"}});
        fireEvent.change(screen.getByLabelText("Interestyay, asualtycay osseslay, andyay otheryay itemizedyay eductionsday"), {
            target: {value: "10000"},
        });
        const baselineCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(baselineCosts);

        fireEvent.change(additions, {target: {value: "5000"}});
        const adjustedCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(adjustedCosts);
        expect(adjustedCosts[0].federalCost).toBe(baselineCosts[0].federalCost);
        expect(adjustedCosts[0].stateCost).toBeLessThan(baselineCosts[0].stateCost);

        fireEvent.change(subtractions, {target: {value: "2000"}});
        const furtherAdjustedCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(furtherAdjustedCosts);
        expect(furtherAdjustedCosts[0].federalCost).toBe(baselineCosts[0].federalCost);
        expect(furtherAdjustedCosts[0].stateCost).toBeGreaterThan(adjustedCosts[0].stateCost);

        fireEvent.change(screen.getByLabelText("Atestay ofyay esidenceray"), {
            target: {value: "TX"},
        });
        expect(
            screen.queryByRole("textbox", {
                name: "Atestay additionsyay orfay interestyay, asualtycay osseslay, andyay otheryay itemizedyay eductionsday",
            }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole("textbox", {
                name: "Atestay ubtractionssay orfay interestyay, asualtycay osseslay, andyay otheryay itemizedyay eductionsday",
            }),
        ).not.toBeInTheDocument();
    });

    it("shows state kiddie-tax parent taxable income only when required", () => {
        const pig = makePigLatinTranslator();
        const props = {
            ...DEFAULT_PROPS,
            studentNumber: 1,
            hidden: false,
            onNameChange: vi.fn(),
            t: pig,
        };
        const label = "Axabletay incomeyay ofyay iddiekay-axtay-applicableyay arentpay, asyay efinedday ybay ethay udentstay'say atestay";
        const {rerender} = render(
            <StudentSection {...props} stayWithinVitaScope={false}/>,
        );

        expect(screen.getByRole("textbox", {name: label})).toBeInTheDocument();

        fireEvent.click(screen.getByRole("radio", {name: "24 oryay olderyay"}));
        expect(screen.queryByRole("textbox", {name: label})).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("radio", {name: "19-23"}));
        expect(screen.getByRole("textbox", {name: label})).toBeInTheDocument();

        rerender(<StudentSection {...props} stayWithinVitaScope={true}/>);
        expect(screen.queryByRole("textbox", {name: label})).not.toBeInTheDocument();

        rerender(<StudentSection {...props} stayWithinVitaScope={false}/>);
        fireEvent.change(screen.getByLabelText("Atestay ofyay esidenceray"), {
            target: {value: "TX"},
        });
        expect(screen.queryByRole("textbox", {name: label})).not.toBeInTheDocument();
    });

    it("uses the student's state and applicable parent's filing status for state kiddie tax", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "50000"}});
        fireEvent.change(screen.getByLabelText("Axabletay incomeyay ofyay Ormfay 8615 (Iddiekay Axtay) applicableyay arentpay"), {
            target: {value: "20000"},
        });
        const zeroStateParentCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(zeroStateParentCosts);
        const stateParentIncome = screen.getByRole("textbox", {
            name: "Axabletay incomeyay ofyay iddiekay-axtay-applicableyay arentpay, asyay efinedday ybay ethay udentstay'say atestay",
        });

        fireEvent.change(stateParentIncome, {target: {value: "100000"}});
        const highStateParentCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(highStateParentCosts);
        expect(highStateParentCosts[0].federalCost).toBe(zeroStateParentCosts[0].federalCost);
        expect(highStateParentCosts[0].stateCost).toBeGreaterThan(zeroStateParentCosts[0].stateCost);

        fireEvent.change(stateParentIncome, {target: {value: "20000"}});
        const jointParentCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(jointParentCosts);

        fireEvent.change(screen.getByLabelText("Ilingfay atusstay ofyay Ormfay 8615 (Iddiekay Axtay) applicableyay arentpay"), {
            target: {value: "single"},
        });
        const singleParentCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(singleParentCosts);

        expect(singleParentCosts[0].stateCost).toBeGreaterThan(jointParentCosts[0].stateCost);
    });

    it("shows the California kiddie-tax parent-income form reference in a tooltip", () => {
        const pig = makePigLatinTranslator();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={pig}
            />,
        );

        const parentIncome = screen.getByRole("textbox", {
            name: "Axabletay incomeyay ofyay iddiekay-axtay-applicableyay arentpay, asyay efinedday ybay ethay udentstay'say atestay",
        });
        const container = parentIncome.parentElement!.parentElement!;
        fireEvent.focus(within(container).getByRole("button"));

        expect(within(container).getByRole("tooltip")).toHaveTextContent("Ormfay FTB 3800, Artpay II, inelay 6");
    });

    it("uses a different state filing status for the student without changing federal tax", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        const stateFilingStatus = screen.getByRole("combobox", {name: "Atestay ilingfay atusstay"});
        expect(stateFilingStatus).toHaveValue("sameAsFederal");
        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "50000"}});
        const federalAndStateCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(federalAndStateCosts);

        fireEvent.change(stateFilingStatus, {target: {value: "hoh"}});
        const stateHohCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(stateHohCosts);

        expect(stateFilingStatus).toHaveValue("hoh");
        expect(stateHohCosts[0].federalCost).toBe(federalAndStateCosts[0].federalCost);
        expect(stateHohCosts[0].stateCost).not.toBe(federalAndStateCosts[0].stateCost);
    });

    it("uses a different state filing status for the applicable parent without changing federal tax", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "50000"}});
        fireEvent.change(screen.getByRole("textbox", {
            name: "Axabletay incomeyay ofyay iddiekay-axtay-applicableyay arentpay, asyay efinedday ybay ethay udentstay'say atestay",
        }), {target: {value: "100000"}});
        const sameAsFederalCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(sameAsFederalCosts);

        const stateParentStatus = screen.getByRole("combobox", {
            name: "Atestay ilingfay atusstay ofyay Ormfay 8615 (Iddiekay Axtay) applicableyay arentpay",
        });
        expect(stateParentStatus).toHaveValue("sameAsFederal");
        fireEvent.change(stateParentStatus, {target: {value: "single"}});
        const stateSingleParentCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(stateSingleParentCosts);

        expect(stateParentStatus).toHaveValue("single");
        expect(stateSingleParentCosts[0].federalCost).toBe(sameAsFederalCosts[0].federalCost);
        expect(stateSingleParentCosts[0].stateCost).not.toBe(sameAsFederalCosts[0].stateCost);
    });

    it("hides AOTC expense inputs and emits LLC costs when the student is ineligible for AOTC", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                llcRules={FederalRules[2026]?.single?.llc}
                t={pig}
            />,
        );

        const eligibleForAotc = screen.getByLabelText("Eligibleyay orfay AOTC-ay") as HTMLInputElement;
        const educationExpenses = screen.getByLabelText("AOTC-ay-ualifiedqay educationyay expensesyay");
        const shiftableScholarships = screen.getByLabelText(
            "Axtay-eefray olarshipsschay iftableshay otay AOTC-ay-ualifiedqay expensesyay",
        );
        expect(eligibleForAotc).toBeChecked();
        expect(educationExpenses.closest("div")).toBeVisible();
        expect(shiftableScholarships.closest("div")).toBeVisible();
        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "50000"}});
        fireEvent.change(educationExpenses, {target: {value: "2500"}});

        const eligibleCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(eligibleCosts);
        expect(eligibleCosts).toHaveLength(2);
        expect(eligibleCosts[0].aotcQualifiedExpenses).toBe(2500);
        expect(eligibleCosts[1]).toHaveProperty("llcQualifiedExpenses", 0);

        fireEvent.click(eligibleForAotc);

        expect(eligibleForAotc).not.toBeChecked();
        expect(educationExpenses.closest("div")).not.toBeVisible();
        expect(shiftableScholarships.closest("div")).not.toBeVisible();
        const ineligibleCosts = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(ineligibleCosts);
        expect(ineligibleCosts).toHaveLength(1);
        expect(ineligibleCosts[0]).toHaveProperty("llcQualifiedExpenses", 0);
        expect(ineligibleCosts[0]).not.toHaveProperty("aotcQualifiedExpenses");
    });

    it("renders LLC expense inputs below the AOTC expense inputs", () => {
        const pig = makePigLatinTranslator();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={pig}
            />,
        );

        const aotcShiftableExpenses = screen.getByLabelText(
            "Axtay-eefray olarshipsschay iftableshay otay AOTC-ay-ualifiedqay expensesyay",
        );
        const minLlcExpenses = screen.getByLabelText("LLC-ay-ualifiedqay educationyay expensesyay");
        const maxAdditionalLlcScholarships = screen.getByLabelText(
            "Axtay-eefray olarshipsschay iftableshay otay LLC-ay-ualifiedqay expensesyay",
        );

        expect(minLlcExpenses).toBeInTheDocument();
        expect(maxAdditionalLlcScholarships).toBeInTheDocument();
        expect(
            aotcShiftableExpenses.compareDocumentPosition(minLlcExpenses) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).not.toBe(0);
        expect(
            minLlcExpenses.compareDocumentPosition(maxAdditionalLlcScholarships) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).not.toBe(0);

        fireEvent.change(minLlcExpenses, {target: {value: "1200"}});
        fireEvent.change(maxAdditionalLlcScholarships, {target: {value: "800"}});
        expect(minLlcExpenses).toHaveValue("1,200");
        expect(maxAdditionalLlcScholarships).toHaveValue("800");
    });

    it("validates minimum LLC expenses against AOTC eligibility and expenses", () => {
        const pig = makePigLatinTranslator();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={pig}
            />,
        );

        const eligibleForAotc = screen.getByLabelText("Eligibleyay orfay AOTC-ay");
        const aotcExpenses = screen.getByLabelText("AOTC-ay-ualifiedqay educationyay expensesyay");
        const llcExpenses = screen.getByLabelText("LLC-ay-ualifiedqay educationyay expensesyay");
        fireEvent.change(llcExpenses, {target: {value: "1200"}});
        fireEvent.blur(llcExpenses);

        expect(screen.getByRole("alert")).toHaveTextContent("Annotcay ebay eatergray anthay aluevay orfay AOTC-ay");

        fireEvent.change(aotcExpenses, {target: {value: "1200"}});
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();

        fireEvent.change(llcExpenses, {target: {value: "1300"}});
        expect(screen.getByRole("alert")).toHaveTextContent("Annotcay ebay eatergray anthay aluevay orfay AOTC-ay");

        fireEvent.click(eligibleForAotc);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("validates shiftable LLC scholarships against AOTC eligibility and scholarships", () => {
        const pig = makePigLatinTranslator();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={false}
                onNameChange={vi.fn()}
                t={pig}
            />,
        );

        const eligibleForAotc = screen.getByLabelText("Eligibleyay orfay AOTC-ay");
        const aotcScholarships = screen.getByLabelText(
            "Axtay-eefray olarshipsschay iftableshay otay AOTC-ay-ualifiedqay expensesyay",
        );
        const llcScholarships = screen.getByLabelText(
            "Axtay-eefray olarshipsschay iftableshay otay LLC-ay-ualifiedqay expensesyay",
        );
        fireEvent.change(llcScholarships, {target: {value: "800"}});
        fireEvent.blur(llcScholarships);

        expect(screen.getByRole("alert")).toHaveTextContent("Annotcay ebay eatergray anthay aluevay orfay AOTC-ay");

        fireEvent.change(aotcScholarships, {target: {value: "800"}});
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();

        fireEvent.change(llcScholarships, {target: {value: "900"}});
        expect(screen.getByRole("alert")).toHaveTextContent("Annotcay ebay eatergray anthay aluevay orfay AOTC-ay");

        fireEvent.click(eligibleForAotc);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("includes at most one out-of-scope AOTC expense point when staying within VITA scope", () => {
        const pig = makePigLatinTranslator();
        const onExpenseCostsChange = vi.fn();
        render(
            <StudentSection
                {...DEFAULT_PROPS}
                studentNumber={1}
                hidden={false}
                stayWithinVitaScope={true}
                onNameChange={vi.fn()}
                onExpenseCostsChange={onExpenseCostsChange}
                t={pig}
            />,
        );

        fireEvent.click(screen.getByRole("radio", {name: "0-17"}));
        fireEvent.change(screen.getByLabelText("AGI-ay"), {target: {value: "2700"}});
        fireEvent.change(screen.getByLabelText("AOTC-ay-ualifiedqay educationyay expensesyay"), {
            target: {value: "1000"},
        });
        fireEvent.change(
            screen.getByLabelText("Axtay-eefray olarshipsschay iftableshay otay AOTC-ay-ualifiedqay expensesyay"),
            {target: {value: "5"}},
        );

        const costs = onExpenseCostsChange.mock.calls.at(-1)?.[0] as StudentExpenseCost[] | undefined;
        assertCalculatedCosts(costs);
        const aotcCosts = costs.filter((cost) => cost.aotcQualifiedExpenses !== undefined);
        expect(aotcCosts.map((cost) => cost.aotcQualifiedExpenses)).toEqual([1000, 1001]);
        expect(aotcCosts.filter((cost) => cost.outOfScopeForVITA)).toHaveLength(1);
        expect(aotcCosts[1]).toMatchObject({aotcQualifiedExpenses: 1001, outOfScopeForVITA: true});
    });
});
