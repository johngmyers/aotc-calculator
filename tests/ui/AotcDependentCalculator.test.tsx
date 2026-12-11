import {cleanup, fireEvent, render, screen, waitFor, within} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";
import {createTranslator, EN_US_BUNDLE, type MessageBundle,} from "../../src/ui/i18n.js";
import {AotcDependentCalculator} from "../../src/ui/AotcDependentCalculator.js";
import {makePigLatinTranslator} from "./pigLatin.js";
import {FederalRules} from "../../src/rules/federal.js";
import {getTooltipButtonForInput} from "./helpers.js";

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

const expectedYears = Object.keys(FederalRules)
    .map(Number)
    .filter(Number.isInteger)
    .sort((a, b) => b - a);

const maxAvailableYear = Math.max(...expectedYears);

describe("AotcDependentCalculator", () => {
    it("renders title, subtitle, and defaults VITA/TCE scope checkbox to unchecked", () => {
        render(<AotcDependentCalculator/>);

        expect(
            screen.getByRole("heading", {
                level: 1,
                name: "Education-Credit Optimizing Calculator",
            }),
        ).toBeInTheDocument();

        expect(
            screen.getByText("For claimants with dependent students"),
        ).toBeInTheDocument();

        const checkbox = screen.getByRole("checkbox", {
            name: "Stay within scope for VITA/TCE",
        });
        expect(checkbox).toBeInTheDocument();
        expect(checkbox).not.toBeChecked();
    });

    it("toggles the VITA/TCE scope checkbox state on click", () => {
        render(<AotcDependentCalculator/>);
        const checkbox = screen.getByRole("checkbox", {
            name: "Stay within scope for VITA/TCE",
        });

        expect(checkbox).not.toBeChecked();
        fireEvent.click(checkbox);
        expect(checkbox).toBeChecked();
        fireEvent.click(checkbox);
        expect(checkbox).not.toBeChecked();
    });

    it("renders scope exclusions as semantic HTML rather than escaped raw tags", () => {
        render(<AotcDependentCalculator/>);

        expect(screen.queryByText(/<ul>/i)).toBeNull();
        expect(screen.queryByText(/<li>/i)).toBeNull();

        const list = screen.getByRole("list");
        const items = within(list).getAllByRole("listitem");
        expect(items.length).toBeGreaterThanOrEqual(2);
        expect(items.some((item) => item.textContent?.includes("Qualified Business Income (QBI)") ?? false)).toBe(true);
    });

    it("exposes a localized calculator settings landmark and interactive help tooltip", () => {
        const pig = makePigLatinTranslator();
        render(<AotcDependentCalculator t={pig}/>);

        const region = screen.getByRole("region", {
            name: pig("calculatorSettingsSectionLabel"),
        });
        expect(region).toBeInTheDocument();

        const checkbox = within(region).getByRole("checkbox");
        expect(checkbox).toHaveAccessibleName(pig("stayWithinVitaScopeLabel"));

        const triggerLabel =
            pig.try("stayWithinVitaScopeTooltipLabel") ??
            pig("helpTooltipDefaultTriggerLabel");
        const button = getTooltipButtonForInput(region, checkbox, triggerLabel);

        expect(screen.queryByRole("tooltip")).toBeNull();

        fireEvent.focus(button);
        const tooltip = screen.getByRole("tooltip");
        expect(tooltip).toHaveTextContent(/8615/);
        expect(tooltip).not.toHaveTextContent(/Keeps student returns within/i);
        expect(button).toHaveAttribute("aria-describedby", tooltip.id);

        fireEvent.keyDown(button, {key: "Escape"});
        expect(screen.queryByRole("tooltip")).toBeNull();
    });

    it("renders localized scope exclusions as semantic HTML using an explicit bundle", () => {
        const customBundle: MessageBundle = {
            ...EN_US_BUNDLE,
            scopeExclusionsBlurb:
                "<p>Excluded for <b>student</b> return:</p><ul><li>First exclusion</li><li>Second exclusion</li></ul>",
        };
        const translator = createTranslator(customBundle, "en-US");

        render(<AotcDependentCalculator t={translator}/>);

        expect(screen.queryByText(/<ul>/i)).toBeNull();
        expect(screen.queryByText(/<li>/i)).toBeNull();

        const list = screen.getByRole("list");
        const items = within(list).getAllByRole("listitem");
        expect(items).toHaveLength(2);
        expect(items[0]).toHaveTextContent("First exclusion");
        expect(items[1]).toHaveTextContent("Second exclusion");
    });

    it("populates tax-year options from FederalRules keys", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);
        const select = screen.getByRole("combobox", {
            name: EN_US_BUNDLE.taxYearLabel,
        }) as HTMLSelectElement;

        const optionValues = Array.from(select.options).map((opt) => Number(opt.value));
        expect(optionValues.sort((a, b) => b - a)).toEqual(expectedYears);
    });

    it("defaults to previous year on or before October 15 and current year after October 15 when present", () => {
        const refYear = expectedYears.length >= 2 ? expectedYears[0] : maxAvailableYear;
        const prevYear = refYear - 1;

        render(<AotcDependentCalculator now={new Date(refYear, 9, 15)}/>);
        const oct15Select = screen.getByRole("combobox", {
            name: EN_US_BUNDLE.taxYearLabel,
        }) as HTMLSelectElement;
        if (expectedYears.includes(prevYear)) {
            expect(Number(oct15Select.value)).toBe(prevYear);
        }

        cleanup();

        render(<AotcDependentCalculator now={new Date(refYear, 9, 16)}/>);
        const oct16Select = screen.getByRole("combobox", {
            name: EN_US_BUNDLE.taxYearLabel,
        }) as HTMLSelectElement;
        if (expectedYears.includes(refYear)) {
            expect(Number(oct16Select.value)).toBe(refYear);
        }
    });

    it("falls back to the highest year in FederalRules when candidate year is absent", () => {
        render(<AotcDependentCalculator now={new Date(1900, 0, 1)}/>);
        const select = screen.getByRole("combobox", {
            name: EN_US_BUNDLE.taxYearLabel,
        }) as HTMLSelectElement;

        expect(Number(select.value)).toBe(maxAvailableYear);
    });

    it("updates selected tax year when changed by the user", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);
        const select = screen.getByRole("combobox", {
            name: EN_US_BUNDLE.taxYearLabel,
        }) as HTMLSelectElement;

        const targetYear = expectedYears.find((y) => y !== Number(select.value)) ?? maxAvailableYear;
        fireEvent.change(select, {target: {value: String(targetYear)}});
        expect(Number(select.value)).toBe(targetYear);
    });
});

describe("Claimant section", () => {
    it("renders a Claimant landmark region and defaults filing status to MFJ", () => {
        render(<AotcDependentCalculator/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        expect(claimantRegion).toBeInTheDocument();

        expect(
            within(claimantRegion).getByRole("heading", {
                level: 2,
                name: EN_US_BUNDLE.claimantSectionTitle,
            }),
        ).toBeInTheDocument();

        const select = within(claimantRegion).getByRole("combobox", {
            name: EN_US_BUNDLE.filingStatusLabel,
        }) as HTMLSelectElement;

        expect(select.value).toBe("mfj");
    });

    it("localizes the Claimant section heading and landmark", () => {
        const pig = makePigLatinTranslator(EN_US_BUNDLE, {preserveHtmlTags: true});
        render(<AotcDependentCalculator t={pig}/>);

        const claimantRegion = screen.getByRole("region", {
            name: pig("claimantSectionTitle"),
        });
        expect(claimantRegion).toBeInTheDocument();
    });

    it("displays disallowed notice with warning symbol for MFS", () => {
        render(<AotcDependentCalculator/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const select = within(claimantRegion).getByRole("combobox", {
            name: EN_US_BUNDLE.filingStatusLabel,
        }) as HTMLSelectElement;

        fireEvent.change(select, {target: {value: "mfs"}});

        expect(
            within(claimantRegion).getByRole("heading", {level: 2, name: "Results"}),
        ).toBeInTheDocument();
        const statusNotice = within(claimantRegion).getByRole("status");
        expect(statusNotice).toHaveTextContent(/⚠/);
        expect(statusNotice).toHaveTextContent(EN_US_BUNDLE.aotcDisallowedByFilingStatus);
    });

    it("removes the disallowed notice when switching back to an allowed filing status", () => {
        render(<AotcDependentCalculator/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const select = within(claimantRegion).getByRole("combobox", {
            name: EN_US_BUNDLE.filingStatusLabel,
        }) as HTMLSelectElement;

        fireEvent.change(select, {target: {value: "mfs"}});
        expect(within(claimantRegion).getByRole("status")).toBeInTheDocument();

        fireEvent.change(select, {target: {value: "mfj"}});
        expect(within(claimantRegion).queryByRole("status")).toBeNull();
    });

    it("localizes the AOTC disallowed notice while preserving the warning symbol", () => {
        const pig = makePigLatinTranslator(EN_US_BUNDLE, {preserveHtmlTags: true});
        render(<AotcDependentCalculator t={pig}/>);

        const claimantRegion = screen.getByRole("region", {
            name: pig("claimantSectionTitle"),
        });
        const select = within(claimantRegion).getByRole("combobox", {
            name: pig("filingStatusLabel"),
        }) as HTMLSelectElement;

        fireEvent.change(select, {target: {value: "mfs"}});
        const statusNotice = within(claimantRegion).getByRole("status");
        expect(statusNotice).toHaveTextContent(
            "⚠ AOTC-ay andyay LLC-ay areyay isallowedday ybay ilingfay atusstay.",
        );
    });

    it("renders AGI input, label, and line tooltip inside Claimant section", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const agiInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.agiLabel,
        }) as HTMLInputElement;

        expect(agiInput).toBeInTheDocument();
        expect(agiInput.value).toBe("");

        const triggerLabel =
            EN_US_BUNDLE.agiTooltipLabel ?? EN_US_BUNDLE.helpTooltipDefaultTriggerLabel;
        const tooltipTrigger = getTooltipButtonForInput(claimantRegion, agiInput, triggerLabel);
        fireEvent.focus(tooltipTrigger);

        const tooltip = screen.getByRole("tooltip");
        expect(tooltip).toHaveTextContent("Form 1040 line 11, Form 1040-SR line 11");
    });

    it("formats claimant AGI with commas and preserves it across filing status changes", () => {
        render(<AotcDependentCalculator/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const agiInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.agiLabel,
        }) as HTMLInputElement;
        const filingStatusSelect = within(claimantRegion).getByRole("combobox", {
            name: EN_US_BUNDLE.filingStatusLabel,
        }) as HTMLSelectElement;

        fireEvent.change(agiInput, {target: {value: "85000"}});
        expect(agiInput.value).toBe("85,000");

        fireEvent.change(filingStatusSelect, {target: {value: "mfs"}});
        expect(agiInput.value).toBe("85,000");

        fireEvent.change(filingStatusSelect, {target: {value: "mfj"}});
        expect(agiInput.value).toBe("85,000");
    });

    it("updates claimant AGI tooltip line when tax year changes", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const yearSelect = screen.getByRole("combobox", {
            name: EN_US_BUNDLE.taxYearLabel,
        }) as HTMLSelectElement;
        const nextYear = expectedYears.find((y) => y !== Number(yearSelect.value));

        if (nextYear !== undefined) {
            fireEvent.change(yearSelect, {target: {value: String(nextYear)}});
        }

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const agiInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.agiLabel,
        });
        const triggerLabel =
            EN_US_BUNDLE.agiTooltipLabel ?? EN_US_BUNDLE.helpTooltipDefaultTriggerLabel;
        const tooltipTrigger = getTooltipButtonForInput(claimantRegion, agiInput, triggerLabel);

        fireEvent.focus(tooltipTrigger);
        const tooltip = screen.getByRole("tooltip");
        expect(tooltip).toHaveTextContent("Form 1040 line 11, Form 1040-SR line 11");
    });

    it("renders required asterisks on AGI and tax before nonrefundable credits", () => {
        render(<AotcDependentCalculator/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const asterisks = claimantRegion.querySelectorAll(".required-indicator");
        expect(asterisks).toHaveLength(2);
        asterisks.forEach((el) => {
            expect(el).toHaveAttribute("aria-hidden", "true");
            expect(el).toHaveTextContent("*");
        });

        const agiRow = within(claimantRegion)
            .getByRole("textbox", {name: EN_US_BUNDLE.agiLabel})
            .closest("div")!;
        const taxRow = within(claimantRegion)
            .getByRole("textbox", {name: EN_US_BUNDLE.taxBeforeNonrefundableCreditsLabel})
            .closest("div")!;
        const creditsRow = within(claimantRegion)
            .getByRole("textbox", {name: EN_US_BUNDLE.nonrefundableCreditsLabel})
            .closest("div")!;

        expect(agiRow.querySelector(".required-indicator")).not.toBeNull();
        expect(taxRow.querySelector(".required-indicator")).not.toBeNull();
        expect(creditsRow.querySelector(".required-indicator")).toBeNull();
    });

    it("hides everything after the disallowed notice when filing status disallows AOTC", () => {
        render(<AotcDependentCalculator/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const filingStatusSelect = within(claimantRegion).getByRole("combobox", {
            name: EN_US_BUNDLE.filingStatusLabel,
        }) as HTMLSelectElement;

        fireEvent.change(filingStatusSelect, {target: {value: "mfs"}});

        const statusNotice = within(claimantRegion).getByRole("status");
        const allElements = Array.from(claimantRegion.querySelectorAll<HTMLElement>("*"));
        const noticeIndex = allElements.indexOf(statusNotice);
        expect(noticeIndex).toBeGreaterThan(-1);

        const elementsAfterNotice = allElements
            .slice(noticeIndex + 1)
            .filter((el) => !statusNotice.contains(el));

        expect(elementsAfterNotice.length).toBeGreaterThan(0);

        const unhidden = elementsAfterNotice
            .filter((el) => el.closest("[hidden]") === null)
            .map((el) => {
                const text = (el.textContent ?? "").trim().slice(0, 40);
                const idPart = el.id ? `#${el.id}` : "";
                const classPart = el.className ? `.${String(el.className).trim().split(/\s+/).join(".")}` : "";
                return `<${el.tagName.toLowerCase()}${idPart}${classPart}> (${JSON.stringify(text)})`;
            });

        expect(unhidden, `Unhidden elements after disallowed notice:\n${unhidden.join("\n")}`).toEqual([]);
    });

    it("validates required AGI on blur and clears on entry", () => {
        render(<AotcDependentCalculator/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const agiInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.agiLabel,
        }) as HTMLInputElement;

        fireEvent.blur(agiInput);
        expect(agiInput).toHaveAttribute("aria-invalid", "true");
        expect(within(claimantRegion).getByRole("alert")).toHaveTextContent(
            EN_US_BUNDLE.valueIsRequired,
        );

        fireEvent.change(agiInput, {target: {value: "50000"}});
        expect(agiInput).not.toHaveAttribute("aria-invalid", "true");
        expect(within(claimantRegion).queryByRole("alert")).toBeNull();
    });

    it("renders tax before nonrefundable credits input and line tooltip inside Claimant section", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const taxInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.taxBeforeNonrefundableCreditsLabel,
        }) as HTMLInputElement;

        expect(taxInput).toBeInTheDocument();
        expect(taxInput.value).toBe("");

        const triggerLabel =
            EN_US_BUNDLE.taxBeforeNonrefundableCreditsTooltipLabel ??
            EN_US_BUNDLE.helpTooltipDefaultTriggerLabel;
        const tooltipTrigger = getTooltipButtonForInput(claimantRegion, taxInput, triggerLabel);
        fireEvent.focus(tooltipTrigger);

        const tooltip = screen.getByRole("tooltip");
        expect(tooltip).toHaveTextContent("Form 1040 line 18, Form 1040-SR line 18");
    });

    it("formats tax before nonrefundable credits with commas and preserves it across filing status changes", () => {
        render(<AotcDependentCalculator/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const taxInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.taxBeforeNonrefundableCreditsLabel,
        }) as HTMLInputElement;
        const filingStatusSelect = within(claimantRegion).getByRole("combobox", {
            name: EN_US_BUNDLE.filingStatusLabel,
        }) as HTMLSelectElement;

        fireEvent.change(taxInput, {target: {value: "12500"}});
        expect(taxInput.value).toBe("12,500");

        fireEvent.change(filingStatusSelect, {target: {value: "mfs"}});
        expect(taxInput.value).toBe("12,500");

        fireEvent.change(filingStatusSelect, {target: {value: "mfj"}});
        expect(taxInput.value).toBe("12,500");
    });

    it("updates tax before nonrefundable credits tooltip line when tax year changes", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const yearSelect = screen.getByRole("combobox", {
            name: EN_US_BUNDLE.taxYearLabel,
        }) as HTMLSelectElement;
        const nextYear = expectedYears.find((y) => y !== Number(yearSelect.value));

        if (nextYear !== undefined) {
            fireEvent.change(yearSelect, {target: {value: String(nextYear)}});
        }

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const taxInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.taxBeforeNonrefundableCreditsLabel,
        });
        const triggerLabel =
            EN_US_BUNDLE.taxBeforeNonrefundableCreditsTooltipLabel ??
            EN_US_BUNDLE.helpTooltipDefaultTriggerLabel;
        const tooltipTrigger = getTooltipButtonForInput(claimantRegion, taxInput, triggerLabel);

        fireEvent.focus(tooltipTrigger);
        const tooltip = screen.getByRole("tooltip");
        expect(tooltip).toHaveTextContent("Form 1040 line 18, Form 1040-SR line 18");
    });

    it("validates required tax before nonrefundable credits on blur and clears on entry", () => {
        render(<AotcDependentCalculator/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const taxInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.taxBeforeNonrefundableCreditsLabel,
        }) as HTMLInputElement;

        fireEvent.blur(taxInput);
        expect(taxInput).toHaveAttribute("aria-invalid", "true");
        expect(within(claimantRegion).getByRole("alert")).toHaveTextContent(
            EN_US_BUNDLE.valueIsRequired,
        );

        fireEvent.change(taxInput, {target: {value: "8000"}});
        expect(taxInput).not.toHaveAttribute("aria-invalid", "true");
        expect(within(claimantRegion).queryByRole("alert")).toBeNull();
    });

    it("renders nonrefundable credits input and line tooltip inside Claimant section", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const creditsInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.nonrefundableCreditsLabel,
        }) as HTMLInputElement;

        expect(creditsInput).toBeInTheDocument();
        expect(creditsInput.value).toBe("");

        const triggerLabel =
            EN_US_BUNDLE.nonrefundableCreditsTooltipLabel ??
            EN_US_BUNDLE.helpTooltipDefaultTriggerLabel;
        const tooltipTrigger = getTooltipButtonForInput(claimantRegion, creditsInput, triggerLabel);
        fireEvent.focus(tooltipTrigger);

        const tooltip = screen.getByRole("tooltip");
        expect(tooltip).toHaveTextContent("Form 1040 line 21, Form 1040-SR line 21");
    });

    it("formats nonrefundable credits with commas and preserves it across filing status changes", () => {
        render(<AotcDependentCalculator/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const creditsInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.nonrefundableCreditsLabel,
        }) as HTMLInputElement;
        const filingStatusSelect = within(claimantRegion).getByRole("combobox", {
            name: EN_US_BUNDLE.filingStatusLabel,
        }) as HTMLSelectElement;

        fireEvent.change(creditsInput, {target: {value: "4200"}});
        expect(creditsInput.value).toBe("4,200");

        fireEvent.change(filingStatusSelect, {target: {value: "mfs"}});
        expect(creditsInput.value).toBe("4,200");

        fireEvent.change(filingStatusSelect, {target: {value: "mfj"}});
        expect(creditsInput.value).toBe("4,200");
    });

    it("updates nonrefundable credits tooltip line when tax year changes", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const yearSelect = screen.getByRole("combobox", {
            name: EN_US_BUNDLE.taxYearLabel,
        }) as HTMLSelectElement;
        const nextYear = expectedYears.find((y) => y !== Number(yearSelect.value));

        if (nextYear !== undefined) {
            fireEvent.change(yearSelect, {target: {value: String(nextYear)}});
        }

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const creditsInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.nonrefundableCreditsLabel,
        });
        const triggerLabel =
            EN_US_BUNDLE.nonrefundableCreditsTooltipLabel ??
            EN_US_BUNDLE.helpTooltipDefaultTriggerLabel;
        const tooltipTrigger = getTooltipButtonForInput(claimantRegion, creditsInput, triggerLabel);

        fireEvent.focus(tooltipTrigger);
        const tooltip = screen.getByRole("tooltip");
        expect(tooltip).toHaveTextContent("Form 1040 line 21, Form 1040-SR line 21");
    });

    it("allows nonrefundable credits to remain empty on blur without required error", () => {
        render(<AotcDependentCalculator/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const creditsInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.nonrefundableCreditsLabel,
        }) as HTMLInputElement;

        fireEvent.blur(creditsInput);
        expect(creditsInput).not.toHaveAttribute("aria-invalid", "true");
        expect(within(claimantRegion).queryByRole("alert")).toBeNull();
    });
});

describe("Early results when AOTC provides no benefit to claimant", () => {
    it("does not show early results before AGI is entered", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const tbncInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.taxBeforeNonrefundableCreditsLabel,
        });
        const creditsInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.nonrefundableCreditsLabel,
        });

        fireEvent.change(tbncInput, {target: {value: "5000"}});
        fireEvent.change(creditsInput, {target: {value: "1000"}});

        expect(
            screen.queryByRole("region", {name: EN_US_BUNDLE.resultsSectionTitle}),
        ).toBeNull();
    });

    it("publishes early Results when AGI phases out AOTC completely even before TBNC is entered", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const agiInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.agiLabel,
        });

        fireEvent.change(agiInput, {target: {value: "200000"}});

        const resultsRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.resultsSectionTitle,
        });
        expect(resultsRegion).toBeInTheDocument();
        expect(
            within(resultsRegion).getByRole("heading", {
                level: 2,
                name: EN_US_BUNDLE.resultsSectionTitle,
            }),
        ).toBeInTheDocument();
        expect(within(resultsRegion).getByRole("status")).toHaveTextContent(
            EN_US_BUNDLE.noAotcBenefitSummary,
        );
        expect(within(resultsRegion).getByRole("status")).toHaveTextContent("⚠");
    });

    it("publishes early Results when AGI phases out AOTC and NC is entered while TBNC is omitted", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const agiInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.agiLabel,
        });
        const creditsInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.nonrefundableCreditsLabel,
        });

        fireEvent.change(agiInput, {target: {value: "200000"}});
        fireEvent.change(creditsInput, {target: {value: "2500"}});

        const resultsRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.resultsSectionTitle,
        });
        expect(resultsRegion).toBeInTheDocument();
        expect(within(resultsRegion).getByRole("status")).toHaveTextContent(
            EN_US_BUNDLE.noAotcBenefitSummary,
        );
    });

    it("does not publish early Results from defaulted TBNC when AGI is in-range and TBNC is omitted", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const agiInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.agiLabel,
        });

        fireEvent.change(agiInput, {target: {value: "50000"}});

        expect(
            screen.queryByRole("region", {name: EN_US_BUNDLE.resultsSectionTitle}),
        ).toBeNull();
    });

    it("publishes early Results when claimant is refundable-ineligible and nonrefundable credits already equal or exceed TBNC", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const filingStatusSelect = within(claimantRegion).getByRole("combobox", {
            name: EN_US_BUNDLE.filingStatusLabel,
        });
        fireEvent.change(filingStatusSelect, {target: {value: "single"}});

        const under18Radio = within(claimantRegion).getByRole("radio", {
            name: /0-17/i,
        });
        fireEvent.click(under18Radio);

        const tbncInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.taxBeforeNonrefundableCreditsLabel,
        });
        const creditsInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.nonrefundableCreditsLabel,
        });

        fireEvent.change(tbncInput, {target: {value: "3000"}});
        fireEvent.change(creditsInput, {target: {value: "3000"}});

        const resultsRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.resultsSectionTitle,
        });
        expect(resultsRegion).toBeInTheDocument();
        expect(within(resultsRegion).getByRole("status")).toHaveTextContent(
            EN_US_BUNDLE.noAotcBenefitSummary,
        );
    });

    it("does not publish early Results when TBNC exceeds nonrefundable credits and AOTC can still help", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const agiInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.agiLabel,
        });
        const tbncInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.taxBeforeNonrefundableCreditsLabel,
        });
        const creditsInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.nonrefundableCreditsLabel,
        });

        fireEvent.change(agiInput, {target: {value: "50000"}});
        fireEvent.change(tbncInput, {target: {value: "5000"}});
        fireEvent.change(creditsInput, {target: {value: "1000"}});

        expect(screen.queryByText(EN_US_BUNDLE.noAotcBenefitSummary)).toBeNull();
    });

    it("hides everything after the early Results section in DOM order", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const agiInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.agiLabel,
        });

        fireEvent.change(agiInput, {target: {value: "200000"}});

        const resultsRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.resultsSectionTitle,
        });
        const main = screen.getByRole("main");
        const allElements = Array.from(main.querySelectorAll<HTMLElement>("*"));
        const resultsIndex = allElements.indexOf(resultsRegion);
        expect(resultsIndex).toBeGreaterThan(-1);

        const elementsAfterResults = allElements
            .slice(resultsIndex + 1)
            .filter((el) => !resultsRegion.contains(el));

        const unhidden = elementsAfterResults
            .filter((el) => el.closest("[hidden]") === null)
            .map((el) => {
                const text = (el.textContent ?? "").trim().slice(0, 40);
                const idPart = el.id ? `#${el.id}` : "";
                const classPart = el.className
                    ? `.${String(el.className).trim().split(/\s+/).join(".")}`
                    : "";
                return `<${el.tagName.toLowerCase()}${idPart}${classPart}> (${JSON.stringify(text)})`;
            });

        expect(
            unhidden,
            `Unhidden elements after early Results section:\n${unhidden.join("\n")}`,
        ).toEqual([]);
    });

    it("retracts early Results when AGI is lowered back into eligible range", () => {
        render(<AotcDependentCalculator now={new Date(2026, 10, 18)}/>);

        const claimantRegion = screen.getByRole("region", {
            name: EN_US_BUNDLE.claimantSectionTitle,
        });
        const agiInput = within(claimantRegion).getByRole("textbox", {
            name: EN_US_BUNDLE.agiLabel,
        });

        fireEvent.change(agiInput, {target: {value: "200000"}});
        expect(
            screen.getByRole("region", {name: EN_US_BUNDLE.resultsSectionTitle}),
        ).toBeInTheDocument();

        fireEvent.change(agiInput, {target: {value: "50000"}});
        expect(
            screen.queryByRole("region", {name: EN_US_BUNDLE.resultsSectionTitle}),
        ).toBeNull();
    });
});

describe("Student section", () => {
    const pig = makePigLatinTranslator();

    it("passes the translator through and renders one student section by default", () => {
        render(
            <AotcDependentCalculator
                t={pig}
                now={new Date("2026-11-23T12:00:00Z")}
            />,
        );

        const expectedTitle = pig("studentSectionTitle", {number: 1});
        const headings = screen.getAllByRole("heading", {name: expectedTitle});
        expect(headings).toHaveLength(1);
        const firstStudent = headings[0].closest("section")!;
        expect(firstStudent).not.toHaveAttribute("hidden");
        expect(
            within(firstStudent).getByLabelText(pig("studentNameLabel")),
        ).not.toHaveAttribute("hidden");
    });

    it("gates the wired student section when claimant filing status is MFS", () => {
        render(
            <AotcDependentCalculator
                t={pig}
                now={new Date("2026-11-23T12:00:00Z")}
            />,
        );

        const claimantRegion = screen.getByRole("region", {
            name: pig("claimantSectionTitle"),
        });
        const filingStatusSelect = within(claimantRegion).getByLabelText(
            pig("filingStatusLabel"),
        );

        fireEvent.change(filingStatusSelect, {
            target: {value: "mfs"},
        });

        const expectedTitle = pig("studentSectionTitle", {number: 1});
        let section: HTMLElement | null = screen.getByRole("heading", {
            name: expectedTitle,
            hidden: true,
        });
        while (section && section.tagName !== "SECTION") {
            section = section.parentElement;
        }

        expect(section).not.toBeNull();
        expect(section).toHaveAttribute("hidden");
    });

    it("gates the wired student section when claimant has no AOTC benefit", () => {
        render(
            <AotcDependentCalculator
                t={pig}
                now={new Date("2026-11-23T12:00:00Z")}
            />,
        );

        const claimantRegion = screen.getByRole("region", {
            name: pig("claimantSectionTitle"),
        });
        fireEvent.change(within(claimantRegion).getByLabelText(pig("agiLabel")), {
            target: {value: "500000"},
        });

        expect(
            screen.getByRole("heading", {name: pig("resultsSectionTitle")}),
        ).toBeInTheDocument();
        const expectedTitle = pig("studentSectionTitle", {number: 1});
        expect(
            screen
                .getByRole("heading", {name: expectedTitle, hidden: true})
                .closest("section"),
        ).toHaveAttribute("hidden");
    });

    it("shows an error result when the student's state has no rules for the selected tax year", () => {
        render(<AotcDependentCalculator t={pig} now={new Date(2026, 11, 1)}/>);

        fireEvent.change(screen.getByLabelText("Axtay yearyay"), {target: {value: "2027"}});

        expect(screen.getByRole("status")).toHaveTextContent(
            "Axtay ulesray areyay unavailableyay orfay ethay udentstay'say atestay andyay axtay yearyay.",
        );

        const firstStudent = screen
            .getByRole("heading", {name: "Udentstay 1"})
            .closest("section")!;
        fireEvent.change(
            within(firstStudent).getByLabelText("Atestay ofyay esidenceray"),
            {target: {value: "FL"}},
        );

        expect(
            screen.queryByText(
                "Axtay ulesray areyay unavailableyay orfay ethay udentstay'say atestay andyay axtay yearyay.",
            ),
        ).toBeNull();
    });

    it("shows LLC results when the student's expense candidates are LLC-only", async () => {
        render(<AotcDependentCalculator t={pig} now={new Date(2026, 11, 1)}/>);

        fireEvent.change(screen.getAllByRole("textbox", {name: "AGI-ay"})[0], {
            target: {value: "50000"},
        });
        fireEvent.change(screen.getAllByRole("textbox")[1], {target: {value: "10000"}});
        fireEvent.click(screen.getByRole("checkbox", {name: "Eligibleyay orfay AOTC-ay"}));
        fireEvent.change(screen.getAllByRole("textbox", {name: "AGI-ay"})[1], {
            target: {value: "50000"},
        });
        const firstStudent = screen
            .getByRole("heading", {name: "Udentstay 1"})
            .closest("section")!;
        fireEvent.change(within(firstStudent).getByRole("textbox", {
            name: "LLC-ay-ualifiedqay educationyay expensesyay",
        }), {target: {value: "1000"}});

        const results = await screen.findByRole("region", {name: "Esultsray"});
        expect(results.textContent).toContain("Ualifiedqay LLC-ay expensesyay $1,000");
        expect(results.textContent).not.toContain("Usableyay AOTC-ay");
        expect(results.textContent).toContain("Usableyay LLC-ay: $200");
    }, 15000);

    it("adds students up to the limit and removes only the last student", () => {
        render(<AotcDependentCalculator t={pig} now={new Date(2026, 11, 1)}/>);

        for (let studentNumber = 2; studentNumber <= 5; studentNumber++) {
            fireEvent.click(screen.getByRole("button", {name: "Addyay udentstay"}));
            expect(
                screen.getByRole("heading", {name: `Udentstay ${studentNumber}`}),
            ).toBeInTheDocument();
        }

        expect(screen.queryByRole("button", {name: "Addyay udentstay"})).toBeNull();

        const fifthStudent = screen
            .getByRole("heading", {name: "Udentstay 5"})
            .closest("section")!;
        const removeButton = within(fifthStudent).getByRole("button", {
            name: "Emoveray udentstay",
        });
        const firstField = fifthStudent.querySelector('input[type="text"]')!;
        expect(
            removeButton.compareDocumentPosition(firstField) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();

        fireEvent.click(removeButton);

        expect(screen.queryByRole("heading", {name: "Udentstay 5"})).toBeNull();
        expect(screen.getByRole("heading", {name: "Udentstay 4"})).toBeInTheDocument();
        expect(screen.getByRole("button", {name: "Addyay udentstay"})).toBeInTheDocument();

        const firstStudent = screen
            .getByRole("heading", {name: "Udentstay 1"})
            .closest("section")!;
        expect(
            within(firstStudent).queryByRole("button", {name: "Emoveray udentstay"}),
        ).toBeNull();
    });

    it("restores a removed student's data when the student is added again", () => {
        render(<AotcDependentCalculator t={pig} now={new Date(2026, 11, 1)}/>);

        fireEvent.click(screen.getByRole("button", {name: "Addyay udentstay"}));

        const secondStudent = screen
            .getByRole("heading", {name: "Udentstay 2"})
            .closest("section")!;
        const studentName = within(secondStudent).getByLabelText("Amenay");
        const studentAgi = within(secondStudent).getByRole("textbox", {name: "AGI-ay"});
        fireEvent.change(studentName, {target: {value: "Second student"}});
        fireEvent.change(studentAgi, {target: {value: "4321"}});

        fireEvent.click(
            within(secondStudent).getByRole("button", {name: "Emoveray udentstay"}),
        );

        const hiddenSecondStudent = screen
            .getByRole("heading", {name: "Udentstay 2", hidden: true})
            .closest("section")!;
        expect(hiddenSecondStudent).toHaveAttribute("hidden");
        expect(within(hiddenSecondStudent).getByLabelText("Amenay")).toHaveValue("Second student");
        expect(
            within(hiddenSecondStudent).getByRole("textbox", {name: "AGI-ay", hidden: true}),
        ).toHaveValue("4,321");

        fireEvent.click(screen.getByRole("button", {name: "Addyay udentstay"}));

        const restoredSecondStudent = screen
            .getByRole("heading", {name: "Udentstay 2"})
            .closest("section")!;
        expect(within(restoredSecondStudent).getByLabelText("Amenay")).toHaveValue("Second student");
        expect(
            within(restoredSecondStudent).getByRole("textbox", {name: "AGI-ay"}),
        ).toHaveValue("4,321");
    });

    it("excludes a removed student's data from calculation results", async () => {
        render(<AotcDependentCalculator t={pig} now={new Date(2026, 11, 1)}/>);

        fireEvent.change(screen.getAllByRole("textbox", {name: "AGI-ay"})[0], {
            target: {value: "50000"},
        });
        fireEvent.change(screen.getAllByRole("textbox")[1], {target: {value: "10000"}});
        fireEvent.click(screen.getByRole("checkbox", {name: "Eligibleyay orfay AOTC-ay"}));
        fireEvent.change(screen.getAllByRole("textbox", {name: "AGI-ay"})[1], {
            target: {value: "50000"},
        });
        fireEvent.change(
            screen.getByRole("textbox", {name: /LLC-ay-ualifiedqay educationyay expenses/}),
            {target: {value: "1000"}},
        );
        await screen.findByRole("region", {name: "Esultsray"});
        fireEvent.click(screen.getByRole("button", {name: "Addyay udentstay"}));
        const secondStudent = screen
            .getByRole("heading", {name: "Udentstay 2"})
            .closest("section")!;
        fireEvent.change(within(secondStudent).getByLabelText("Amenay"), {
            target: {value: "Second student"},
        });
        fireEvent.change(within(secondStudent).getByRole("textbox", {name: "AGI-ay"}), {
            target: {value: "50000"},
        });
        fireEvent.click(
            within(secondStudent).getByRole("checkbox", {name: "Eligibleyay orfay AOTC-ay"}),
        );
        fireEvent.change(
            within(secondStudent).getByRole("textbox", {name: /LLC-ay-ualifiedqay educationyay expenses/}),
            {target: {value: "1000"}},
        );

        await waitFor(() =>
            expect(screen.getByRole("region", {name: "Esultsray"})).toHaveTextContent("Second student"),
        );

        fireEvent.click(
            within(secondStudent).getByRole("button", {name: "Emoveray udentstay"}),
        );

        await waitFor(() =>
            expect(screen.getByRole("region", {name: "Esultsray"})).not.toHaveTextContent("Second student"),
        );
    }, 15000);

    it("focuses the new student's name field after adding a student", () => {
        render(<AotcDependentCalculator t={pig} now={new Date(2026, 11, 1)}/>);

        fireEvent.click(screen.getByRole("button", {name: "Addyay udentstay"}));

        const secondStudent = screen
            .getByRole("heading", {name: "Udentstay 2"})
            .closest("section")!;
        const studentName = within(secondStudent).getByLabelText("Amenay");
        expect(document.activeElement).toBe(studentName);
    });

    it("focuses the add student button after removing a student", () => {
        render(<AotcDependentCalculator t={pig} now={new Date(2026, 11, 1)}/>);

        for (let studentNumber = 2; studentNumber <= 5; studentNumber++) {
            fireEvent.click(screen.getByRole("button", {name: "Addyay udentstay"}));
        }

        const fifthStudent = screen
            .getByRole("heading", {name: "Udentstay 5"})
            .closest("section")!;
        fireEvent.click(
            within(fifthStudent).getByRole("button", {name: "Emoveray udentstay"}),
        );

        const addButton = screen.getByRole("button", {name: "Addyay udentstay"});
        expect(document.activeElement).toBe(addButton);
    });
});
