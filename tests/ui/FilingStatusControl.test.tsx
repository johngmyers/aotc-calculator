import {cleanup, fireEvent, render, screen, within} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";
import {FilingStatusControl} from "../../src/ui/FilingStatusControl.js";
import {makePigLatinTranslator} from "./pigLatin.js";

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe("FilingStatus", () => {
    it("renders translated filing statuses in order for nondependents", () => {
        render(
            <FilingStatusControl
                id="filing-status"
                labelKey="filingStatusLabel"
                value="mfj"
                onChange={vi.fn()}
                t={makePigLatinTranslator()}
            />,
        );

        const select = screen.getByRole("combobox", {name: "Ilingfay atusstay"});
        expect(select).toHaveValue("mfj");
        expect(within(select).getAllByRole("option").map((option) => [option.getAttribute("value"), option.textContent]))
            .toEqual([
                ["single", "Inglesay"],
                ["hoh", "Eadhay ofyay Ouseholdhay"],
                ["mfj", "Arriedmay Ilingfay Ointlyjay"],
                ["mfs", "Arriedmay Ilingfay Eparatelysay"],
                ["qss", "Ualifyingqay Urvivingsay Ousespay"],
            ]);
    });

    it("omits MFJ and QSS for dependents", () => {
        render(
            <FilingStatusControl
                id="dependent-filing-status"
                labelKey="filingStatusLabel"
                value="single"
                onChange={vi.fn()}
                isDependent={true}
                t={makePigLatinTranslator()}
            />,
        );

        const select = screen.getByRole("combobox", {name: "Ilingfay atusstay"});
        expect(within(select).getAllByRole("option").map((option) => option.getAttribute("value")))
            .toEqual(["single", "hoh", "mfs"]);
    });

    it("passes the selected filing status to onChange", () => {
        const onChange = vi.fn();
        render(
            <FilingStatusControl
                id="filing-status"
                labelKey="filingStatusLabel"
                value="single"
                onChange={onChange}
                isDependent={false}
                t={makePigLatinTranslator()}
            />,
        );

        fireEvent.change(screen.getByRole("combobox", {name: "Ilingfay atusstay"}), {
            target: {value: "hoh"},
        });

        expect(onChange).toHaveBeenCalledWith("hoh");
    });

    it("defaults to the federal filing status and follows federal changes until a state status is selected", () => {
        const onChange = vi.fn();
        const props = {
            id: "state-filing-status",
            labelKey: "filingStatusLabel" as const,
            federalValue: "single" as const,
            onChange,
            isDependent: true,
            t: makePigLatinTranslator(),
        };
        const {rerender} = render(<FilingStatusControl {...props}/>);

        const select = screen.getByRole("combobox", {name: "Ilingfay atusstay"});
        expect(select).toHaveValue("sameAsFederal");
        expect(onChange).toHaveBeenLastCalledWith("single");
        expect(within(select).getAllByRole("option").map((option) => [option.getAttribute("value"), option.textContent]))
            .toEqual([
                ["sameAsFederal", "Amesay asyay ederalfay"],
                ["single", "Inglesay"],
                ["hoh", "Eadhay ofyay Ouseholdhay"],
                ["mfs", "Arriedmay Ilingfay Eparatelysay"],
            ]);

        rerender(<FilingStatusControl {...props} federalValue="mfs"/>);
        expect(select).toHaveValue("sameAsFederal");
        expect(onChange).toHaveBeenLastCalledWith("mfs");

        fireEvent.change(select, {target: {value: "hoh"}});
        expect(onChange).toHaveBeenLastCalledWith("hoh");

        rerender(<FilingStatusControl {...props} federalValue="single"/>);
        expect(select).toHaveValue("hoh");
        expect(onChange).toHaveBeenLastCalledWith("hoh");

        fireEvent.change(select, {target: {value: "sameAsFederal"}});
        expect(onChange).toHaveBeenLastCalledWith("single");
    });

    it("keeps the overridden state status when the federal filing status changes", () => {
        const onChange = vi.fn();
        const props = {
            id: "state-filing-status",
            labelKey: "filingStatusLabel" as const,
            federalValue: "single" as const,
            onChange,
            t: makePigLatinTranslator(),
        };
        const {rerender} = render(<FilingStatusControl {...props}/>);
        const select = screen.getByRole("combobox", {name: "Ilingfay atusstay"});

        fireEvent.change(select, {target: {value: "hoh"}});
        expect(onChange).toHaveBeenLastCalledWith("hoh");

        rerender(<FilingStatusControl {...props} federalValue="mfs"/>);

        expect(select).toHaveValue("hoh");
        expect(onChange).toHaveBeenLastCalledWith("hoh");
    });
});