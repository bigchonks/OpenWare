// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { currentSlide } from "../../model/document.ts";
import { childElements, findChild, type XmlElement } from "../../model/xml.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: "one two" });
});

const runs = () => currentSlide()?.objects[0]?.text?.paragraphs[0]?.runs ?? [];
const highlights = () => runs().map((run) => [run.text, run.highlight?.hex ?? null]);

/** The names of what the first run's properties hold, in order. */
function runParts(): string[] {
	const paragraph = findChild(currentSlide()?.objects[0]?.source, "p:txBody/a:p");
	const properties: XmlElement | undefined = findChild(paragraph, "a:r/a:rPr");
	return childElements(properties).map(({ name }) => name);
}

describe("text.highlight", () => {
	it("highlights the selected text and takes the highlight away", async () => {
		await tool.run("text.select", { start: 4, end: 7 });
		await tool.run("text.highlight", { colour: "Grey -25%" });
		expect(highlights()).toEqual([
			["one ", null],
			["two", "#C0C0C0"],
		]);
		expect(tool.state().history.undo[0]).toBe("Text Highlight Colour");
		await tool.run("text.highlight", { colour: "No Colour" });
		expect(highlights()).toEqual([["one two", null]]);
	});

	it("highlights what is typed next at a text cursor", async () => {
		await tool.run("text.highlight", { colour: "Pink" });
		await tool.run("text.type", { text: "!" });
		expect(highlights().at(-1)).toEqual(["!", "#FF00FF"]);
	});

	it("refuses anything but its colours and changes nothing", async () => {
		await tool.run("select.none");
		for (const colour of [undefined, 1e300, "Orange", null, ["Yellow"]]) {
			await expect(tool.run("text.highlight", { colour })).rejects.toThrow();
		}
		expect(highlights()).toEqual([["one two", null]]);
	});
});

describe("text.shadow", () => {
	it("gives all the text a shadow unless all of it has one", async () => {
		await tool.run("text.select", { start: 0, end: 3 });
		await tool.run("text.shadow");
		expect(tool.state().pressed).toContain("Text Shadow");
		await tool.run("select.none");
		expect(tool.state().pressed).not.toContain("Text Shadow");
		await tool.run("text.shadow");
		expect(runs()).toHaveLength(1);
		const shadow = runs()[0]?.shadow;
		expect(shadow).toMatchObject({ blur: 3, colour: { hex: "#000000", transparency: 56.863 } });
		expect(shadow?.across).toBeCloseTo(2.121, 3);
		expect(shadow?.down).toBeCloseTo(2.121, 3);
		await tool.run("text.shadow");
		expect(runs()[0]?.shadow).toBeNull();
	});

	it("writes the effects, the highlight and the colour in the order files want", async () => {
		await tool.run("select.none");
		await tool.run("text.highlight", { colour: "Yellow" });
		await tool.run("text.shadow", { on: true });
		await tool.run("text.font-colour", { colour: "Red" });
		expect(runParts()).toEqual(["a:solidFill", "a:effectLst", "a:highlight"]);
	});

	it("refuses anything but true or false", async () => {
		await expect(tool.run("text.shadow", { on: 7 })).rejects.toThrow();
		expect(runs()[0]?.shadow).toBeNull();
	});
});
