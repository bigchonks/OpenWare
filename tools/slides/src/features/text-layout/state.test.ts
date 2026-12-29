// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { currentSlide } from "../../model/document.ts";
import { columnsShown, tabsShown, textLayoutShown } from "./state.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: "Plan" });
	await tool.run("select.none");
	await tool.run("object.select", { objects: ["Title 1"] });
});

const title = () => currentSlide()?.objects.find(({ name }) => name === "Title 1");

describe("the text layout commands", () => {
	it("show what they set", async () => {
		await tool.run("text.columns", { number: 3 });
		await tool.run("text.columns", { spacing: 18 });
		expect(columnsShown()).toEqual({ number: 3, spacing: 18 });
		await tool.run("text.direction", { direction: "rotate-270" });
		await tool.run("text.wrap");
		await tool.run("text.margins", { left: 0 });
		expect(textLayoutShown()).toMatchObject({ direction: "rotate-270", wraps: false });
		expect(textLayoutShown().margins).toMatchObject({ left: 0, right: 7.2 });
		await tool.run("text.wrap");
		expect(textLayoutShown().wraps).toBe(true);
	});

	it("sets and clears tab stops", async () => {
		const stops = [
			{ position: 144, alignment: "Decimal" },
			{ position: 72, alignment: "Centre" },
		];
		await tool.run("format.tabs", { stops });
		expect(tabsShown()).toEqual({ stops: stops.toReversed(), defaultStops: 72 });
		await tool.run("format.tabs", { clear: [72], defaultStops: 36 });
		expect(tabsShown()).toEqual({ stops: stops.slice(0, 1), defaultStops: 36 });
		await tool.run("format.tabs", { clear: "all" });
		expect(tabsShown().stops).toEqual([]);
	});

	it("shrinks text until it fits, and lets it grow back", async () => {
		await tool.run("text.autofit", { mode: "shrink-on-overflow" });
		expect(title()?.text?.scale).toBe(1);
		await tool.run("text.edit", { object: "Title 1", at: "end" });
		await tool.run("text.type", { text: "\nmore".repeat(5) });
		expect(title()?.text?.scale).toBeLessThan(1);
		await tool.run("edit.undo");
		expect(title()?.text?.scale).toBe(1);
	});

	it("gives a placeholder a frame of its own as it follows its text", async () => {
		const before = title();
		await tool.run("text.autofit", { mode: "resize-shape" });
		expect(title()?.height).toBeLessThan(before?.height ?? 0);
		expect(title()?.top).toBeCloseTo(before?.top ?? 0);
	});

	it("change nothing for bad arguments", async () => {
		const before = title()?.source;
		const calls: [string, Record<string, unknown>][] = [
			["text.direction", {}],
			["text.direction", { direction: 1e9 }],
			["text.columns", {}],
			["text.columns", { number: 1.5 }],
			["text.columns", { number: "2" }],
			["text.columns", { spacing: 1e9 }],
			["format.tabs", {}],
			["format.tabs", { stops: 1e9 }],
			["format.tabs", { stops: [null] }],
			["format.tabs", { stops: [{ position: "9" }] }],
			["format.tabs", { stops: [{ position: 9, alignment: "Up" }] }],
			["format.tabs", { stops: Array.from({ length: 33 }, (_, at) => ({ position: at })) }],
			["format.tabs", { clear: "some" }],
			["format.tabs", { defaultStops: 0 }],
			["text.autofit", {}],
			["text.margins", {}],
			["text.margins", { left: Number.NaN }],
			["text.margins", { top: -1 }],
			["text.wrap", { on: "yes" }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), command).rejects.toThrow();
		}
		expect(title()?.source).toBe(before);
	});
});
