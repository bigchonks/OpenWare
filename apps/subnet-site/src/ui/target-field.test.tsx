import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vitest";
import { TargetField, targetOptions, targetProblem } from "./target-field.tsx";

describe("targetOptions", () => {
	it("lists what exists and what the control is already on, once each, in order", () => {
		expect(targetOptions(["pdf-toolkit", "audio-editor"], ["retired", "pdf-toolkit"])).toEqual([
			"audio-editor",
			"pdf-toolkit",
			"retired",
		]);
	});
});

describe("targetProblem", () => {
	const projects = ["audio-editor", "pdf-toolkit"];

	it("accepts a listed target", () => {
		expect(targetProblem("pdf-toolkit", projects, "project")).toBeNull();
	});

	it("refuses a target that is not listed", () => {
		expect(targetProblem("pdf-tolkit", projects, "project")).toBe(
			"pdf-tolkit is not a known project.",
		);
	});

	it("asks for a target when there is none", () => {
		expect(targetProblem("", projects, "project")).toBe("Choose a project.");
		expect(targetProblem("", null, "coldkey")).toBe("Enter a coldkey.");
	});

	it("takes any text when there is no list", () => {
		expect(targetProblem("5Fcoldkey", null, "coldkey")).toBeNull();
	});
});

describe("TargetField", () => {
	let dispose = () => {};

	function mount(options: () => string[] | null) {
		const [value, setValue] = createSignal("");
		const host = document.createElement("div");
		document.body.append(host);
		dispose = render(
			() => (
				<TargetField
					label="Project ID"
					name="target"
					noun="project"
					value={value()}
					options={options()}
					typedHint="No project list is available."
					onChange={setValue}
				/>
			),
			host,
		);
		return { host, value, setValue };
	}

	afterEach(() => {
		dispose();
		document.body.replaceChildren();
	});

	it("offers the listed targets, with none chosen to start with", () => {
		const { host, value } = mount(() => ["audio-editor", "pdf-toolkit"]);
		const select = host.querySelector("select") as HTMLSelectElement;
		expect([...select.options].map((option) => option.value)).toEqual([
			"",
			"audio-editor",
			"pdf-toolkit",
		]);
		expect(select.value).toBe("");
		expect(host.querySelector("input")).toBeNull();

		select.value = "pdf-toolkit";
		select.dispatchEvent(new Event("change", { bubbles: true }));
		expect(value()).toBe("pdf-toolkit");
	});

	it("shows nothing chosen again once the value is cleared", () => {
		const { host, setValue } = mount(() => ["audio-editor", "pdf-toolkit"]);
		const select = host.querySelector("select") as HTMLSelectElement;
		setValue("pdf-toolkit");
		expect(select.value).toBe("pdf-toolkit");
		setValue("");
		expect(select.value).toBe("");
	});

	it("takes typed text, and says why, while there is no list", () => {
		const { host, value } = mount(() => null);
		const input = host.querySelector("input") as HTMLInputElement;
		expect(host.querySelector("select")).toBeNull();
		expect(document.getElementById(input.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
			"No project list is available.",
		);

		input.value = "pdf-toolkit";
		input.dispatchEvent(new InputEvent("input", { bubbles: true }));
		expect(value()).toBe("pdf-toolkit");
	});

	it("switches to the list once it loads", () => {
		const [options, setOptions] = createSignal<string[] | null>(null);
		const { host } = mount(options);
		setOptions(["pdf-toolkit"]);
		expect(host.querySelector("input")).toBeNull();
		expect(host.querySelector("select")).not.toBeNull();
	});
});
