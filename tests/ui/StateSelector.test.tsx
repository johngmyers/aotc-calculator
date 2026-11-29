import {afterEach, describe, expect, it, vi} from "vitest";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {getDefaultState, StateSelector} from "../../src/ui/StateSelector.js";
import {makePigLatinTranslator} from "./pigLatin.js";
import type {State} from "../../src/rules/state.js";

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe("getDefaultState", () => {
    it("defaults to CA when 2026 CA rules exist", () => {
        expect(getDefaultState(2026)).toBe("CA");
    });

    it("falls back to FL when CA rules are absent for the tax year", () => {
        expect(getDefaultState(2027)).toBe("FL");
    });
});

describe("StateSelector", () => {
    const t = makePigLatinTranslator();

    it("renders localized options sorted alphabetically by label", () => {
        render(
            <StateSelector
                aria-label={t("stateOfResidenceLabel")}
                taxYear={2026}
                value="CA"
                onValueChange={vi.fn()}
                t={t}
            />,
        );

        const options = screen.getAllByRole("option");
        const labels = options.map((opt) => opt.textContent ?? "");
        const expectedSorted = [...labels].sort((a, b) =>
            a.localeCompare(b, t.getLocale()),
        );

        expect(labels).toEqual(expectedSorted);
        expect(labels).toContain(t("stateNameCA"));
        expect(labels).toContain(t("stateNameFL"));
    });

    it("invokes onValueChange when a valid state is chosen", () => {
        const onValueChange = vi.fn<(state: State) => void>();
        render(
            <StateSelector
                aria-label={t("stateOfResidenceLabel")}
                taxYear={2026}
                value="CA"
                onValueChange={onValueChange}
                t={t}
            />,
        );

        const select = screen.getByLabelText(t("stateOfResidenceLabel"));
        fireEvent.change(select, {target: {value: "TX"}});
        expect(onValueChange).toHaveBeenCalledWith("TX");
    });

    it("preserves an invalid value across tax years with aria-invalid and hides it from selectable options", () => {
        const {rerender} = render(
            <StateSelector
                aria-label={t("stateOfResidenceLabel")}
                taxYear={2026}
                value="CA"
                onValueChange={vi.fn()}
                t={t}
            />,
        );

        rerender(
            <StateSelector
                aria-label={t("stateOfResidenceLabel")}
                taxYear={2027}
                value="CA"
                onValueChange={vi.fn()}
                t={t}
            />,
        );

        const select = screen.getByLabelText(t("stateOfResidenceLabel"));
        expect(select).toHaveValue("CA");
        expect(select).toHaveAttribute("aria-invalid", "true");
        expect(select).toHaveClass("state-selector--invalid");

        const hiddenCaOption = select.querySelector('option[value="CA"]');
        expect(hiddenCaOption).toHaveAttribute("disabled");
        expect(hiddenCaOption).toHaveAttribute("hidden");
        expect(hiddenCaOption).toHaveTextContent(t("stateNameCA"));
    });

    it("respects hidden and disabled props on wrapper and select", () => {
        const {container} = render(
            <StateSelector
                aria-label={t("stateOfResidenceLabel")}
                taxYear={2026}
                value="CA"
                onValueChange={vi.fn()}
                t={t}
                hidden
                disabled
            />,
        );

        const wrapper = container.querySelector(".state-selector-wrapper");
        const select = screen.getByLabelText(t("stateOfResidenceLabel"));
        expect(wrapper).toHaveAttribute("hidden");
        expect(select).toBeDisabled();
    });
});
