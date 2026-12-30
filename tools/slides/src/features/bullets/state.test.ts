// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { paragraphsNow } from "../../model/format-paragraphs.ts";
import { placeholderList } from "./state.ts";

let tool: ReturnType<typeof createSession>;

const SUBTITLE = "Subtitle 2";
const PIXEL = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Selects the body of a new Title and Content slide, which holds three paragraphs. */
async function selectContent(): Promise<void> {
	await tool.run("slide.new", { layout: "Title and Content" });
	const name = "Content Placeholder 2";
	await tool.run("text.edit", { object: name });
	await tool.run("text.type", { text: "One\nTwo\nThree" });
	await tool.run("object.select", { objects: [name] });
}

const run = (command: string, args = {}) => tool.run(command, args);
const settings = (typed = {}) =>
	run("dialog.settings", { command: "format.bullets-numbering", settings: typed });
const labels = () => paragraphsNow().map((paragraph) => paragraph.label);
const indents = () => paragraphsNow().map(({ marginLeft, indent }) => [marginLeft, indent]);

beforeEach(async () => {
	tool = createSession();
	await run("file.new");
	await run("text.edit", { object: SUBTITLE });
	await run("text.type", { text: "One\nTwo" });
	await run("select.none");
});

describe("bullets and numbering", () => {
	it("draw every style, and tell it again from the paragraph", async () => {
		const drawn = {
			"Hollow Round Bullets": "o",
			"Filled Square Bullets": "▪",
			"Hollow Square Bullets": "❑",
			"Star Bullets": "❖",
			"Arrow Bullets": "➢",
			"Tick Bullets": "✓",
		};
		for (const [style, label] of Object.entries(drawn)) {
			await run("paragraph.bullets", { style });
			expect(labels()).toEqual([label, label]);
			expect(await settings()).toMatchObject({ style, size: 100, colour: "Automatic" });
		}
		await run("paragraph.numbering", { style: "i. ii. iii." });
		expect(labels()).toEqual(["i.", "ii."]);
		expect(tool.state().pressed).toContain("Numbering");
		expect(tool.state().pressed).not.toContain("Bullets");
	});

	it("make room for the list and give it back", async () => {
		expect(indents()).toEqual([
			[0, 0],
			[0, 0],
		]);
		await run("paragraph.bullets");
		expect(indents()[0]).toEqual([30, -30]);
		await run("paragraph.numbering");
		expect(indents()[0]).toEqual([36, -36]);
		await run("paragraph.numbering");
		expect(indents()[0]).toEqual([0, 0]);
	});

	it("go back to the indents of the placeholder's own list", async () => {
		await selectContent();
		const own = indents();
		await run("paragraph.numbering");
		expect(indents()).not.toEqual(own);
		await run("paragraph.bullets");
		expect(indents()).toEqual(own);
		await run("paragraph.bullets");
		await run("paragraph.bullets");
		expect(indents()).toEqual(own);
	});

	it("take the indents of each level, with room for a number", async () => {
		await selectContent();
		await run("paragraph.increase-level");
		expect(indents()[0]).toEqual([54, -18]);
		await run("paragraph.numbering");
		await run("paragraph.increase-level");
		expect(indents()[0]?.[0]).toBeGreaterThan(90);
		for (let level = 3; level < 9; level += 1) await run("paragraph.increase-level");
		expect(tool.state().disabled).toContain("paragraph.increase-level");
		expect(tool.state().disabled).not.toContain("paragraph.decrease-level");
	});
});

describe("the Bullets and Numbering dialog", () => {
	it("keeps the settings left out", async () => {
		await selectContent();
		await run("format.bullets-numbering", { style: "A. B. C.", startAt: 3, size: 80 });
		await run("format.bullets-numbering", { colour: "#112233" });
		expect(labels()).toEqual(["C.", "D.", "E."]);
		expect(await settings()).toMatchObject({ size: 80, startAt: 3, colour: "#112233" });
		expect(tool.state().recentColours).toEqual(["#112233"]);
		await run("format.bullets-numbering", { colour: "Automatic", startAt: 1 });
		expect(labels()).toEqual(["A.", "B.", "C."]);
	});

	it("shows what is typed, and puts back the placeholder's list on Reset", async () => {
		await selectContent();
		const own = await settings();
		expect(own).toMatchObject({ style: "Filled Round Bullets", size: 100, startAt: 1 });
		expect(await settings({ style: "Tick Bullets", size: 50 })).toMatchObject({
			style: "Tick Bullets",
			size: 50,
		});
		await run("format.bullets-numbering", { style: "1) 2) 3)", size: 50, colour: "Red" });
		await run("format.bullets-numbering", { ...placeholderList() });
		expect(await settings()).toEqual(own);
	});

	it("takes any character as a bullet, in a font or the text's", async () => {
		await run("format.bullets-numbering", { character: "1F600", font: "Lato" });
		expect(labels()).toEqual(["😀", "😀"]);
		expect(await settings()).toMatchObject({ style: "", character: "1F600", font: "Lato" });
		await run("format.bullets-numbering", { character: "2756" });
		expect(paragraphsNow()[0]?.bullet.font).toBeNull();
	});
});

it("makes a picture the bullet, and keeps it in the file", async () => {
	await run("object.select", { objects: [SUBTITLE] });
	await run("paragraph.picture-bullet", { files: [{ name: "dot.png", bytes: PIXEL }] });
	expect(tool.state().pressed).toContain("Bullets");
	await tool.open([await tool.save()]);
	await run("object.select", { objects: [SUBTITLE] });
	const [first, second] = paragraphsNow().map((paragraph) => paragraph.bullet.image);
	expect(first).toMatch(/^ppt\/media\/image\d+\.png$/);
	expect(second).toBe(first);
});

it("answers bad arguments with a problem and changes nothing", async () => {
	await run("object.select", { objects: [SUBTITLE] });
	const { problem: _, ...before } = tool.state();
	const text = new TextEncoder().encode("No picture");
	const calls: [string, Record<string, unknown>][] = [
		["paragraph.bullets", { style: "1. 2. 3." }],
		["paragraph.numbering", { style: null }],
		["format.bullets-numbering", { size: 24 }],
		["format.bullets-numbering", { startAt: 1.5 }],
		["format.bullets-numbering", { startAt: 1e9 }],
		["format.bullets-numbering", { style: "Tick Bullets", colour: "Mauve" }],
		["format.bullets-numbering", { character: "0A" }],
		["format.bullets-numbering", { character: "D800" }],
		["format.bullets-numbering", { font: "Lato" }],
		["paragraph.picture-bullet", {}],
		["paragraph.picture-bullet", { files: [null] }],
		["paragraph.picture-bullet", { files: [{ name: "notes.txt", bytes: text }] }],
	];
	for (const [command, args] of calls) {
		await expect(run(command, args), JSON.stringify(args)).rejects.toThrow();
		const { problem, ...after } = tool.state();
		expect(problem, command).toBeTruthy();
		expect(after).toEqual(before);
	}
});
