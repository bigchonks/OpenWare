// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { currentSlide } from "../../model/document.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: "one two" });
});

const runs = () => currentSlide()?.objects[0]?.text?.paragraphs[0]?.runs ?? [];
const shown = () => tool.run("dialog.settings", { command: "format.font" });

describe("format.font", () => {
	it("applies all it is given as one step and leaves the rest", async () => {
		await tool.run("select.none");
		await tool.run("text.select", { object: "Title 1", start: 0, end: 3 });
		await tool.run("format.font", {
			font: "+Body",
			style: "Bold",
			size: 20,
			colour: "Accent 1",
			underline: "Wavy line",
			underlineColour: "Red",
			kerning: false,
		});
		expect(runs()).toHaveLength(2);
		expect(runs()[0]).toMatchObject({
			size: 20,
			bold: true,
			italic: false,
			underline: "wavy",
			underlineColour: { hex: "#FF0000" },
			kerning: 0,
		});
		expect(tool.state().history.undo[0]).toBe("Font");
		await tool.run("format.font", { underlineColour: "Automatic" });
		expect(runs()[0]?.underlineColour).toBeNull();
		await tool.run("edit.undo");
		await tool.run("edit.undo");
		expect(runs()).toHaveLength(1);
	});

	it("opens blank where the text differs", async () => {
		await tool.run("text.select", { start: 0, end: 3 });
		await tool.run("format.font", { style: "Italic", size: 20, smallCaps: true });
		await tool.run("text.select", { start: 0, end: 7 });
		expect(await shown()).toMatchObject({
			style: "",
			size: null,
			smallCaps: null,
			allCaps: false,
			underline: "(none)",
			underlineColour: "Automatic",
		});
	});

	it("refuses what a setting does not take and changes nothing", async () => {
		await tool.run("select.none");
		await tool.run("text.select", { object: "Title 1", start: 0, end: 7 });
		const before = runs();
		for (const args of [
			{ size: 1e300 },
			{ size: 0 },
			{ offset: -101 },
			{ by: -1 },
			{ kerningFrom: "14" },
			{ underline: "Zigzag" },
			{ underlineColour: 7 },
			{ colour: "Nothing" },
			{ smallCaps: null },
			{ font: "" },
		]) {
			await expect(tool.run("format.font", args)).rejects.toThrow();
		}
		await tool.run("format.font", {});
		expect(runs()).toEqual(before);
	});
});

describe("text.superscript and text.subscript", () => {
	it("replace each other and read as pressed", async () => {
		await tool.run("text.select", { start: 0, end: 7 });
		await tool.run("text.superscript");
		expect(tool.state().pressed).toContain("Superscript");
		await tool.run("text.subscript", { on: true });
		expect(tool.state().pressed).toContain("Subscript");
		expect(tool.state().pressed).not.toContain("Superscript");
		expect(runs()[0]?.offset).toBe(-25);
		await tool.run("text.subscript");
		expect(runs()[0]?.offset).toBe(0);
		await expect(tool.run("text.subscript", { on: "yes" })).rejects.toThrow();
	});
});

describe("text.character-spacing", () => {
	it("takes the spacings of its menu alone", async () => {
		await tool.run("text.select", { start: 0, end: 7 });
		await tool.run("text.character-spacing", { spacing: "tight" });
		expect(runs()[0]?.spacing).toBe(-1.5);
		await expect(tool.run("text.character-spacing", { spacing: 1e300 })).rejects.toThrow();
		await expect(tool.run("text.character-spacing")).rejects.toThrow();
		expect(runs()[0]?.spacing).toBe(-1.5);
	});
});
