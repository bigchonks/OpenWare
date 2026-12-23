import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	descendants,
	expectSettings,
	isOn,
	makeLine,
	numberAt,
	openFile,
	openFixture,
	place,
	random,
	saveDocx,
	setting,
	textAt,
	textsIn,
} from "./support.ts";
import { expectDisabled, exportPdf, fileOf } from "./support-pages.ts";

// Words with three possible breaks or more of which, in Inter at 12 pt between Normal margins, a
// whole number and the start of another up to a break fit a line, with room to spare either way.
// Four words like Internationalisation fill the line but for 8 pt, so none of them is ever broken.
const WORDS = [
	...["Conversation", "Interpretation", "Accommodation", "Classification", "Configuration"],
] as const;
const CAPITALS = ["CONVERSATION", "RECOMMENDATION", "INVESTIGATION", "INDEPENDENCE"] as const;
/** What a hyphen at a line's end reads as in a PDF. */
const HYPHEN = /[-\u00AD\u2010]/;

/** One paragraph of a word 40 times or more, a space after each. */
function repeated(values: Random, text: string) {
	return fileOf(values, { blocks: [`${text} `.repeat(values.int(40, 60))] });
}

const pdfText = async (tool: Awaited<ReturnType<typeof openFile>>) =>
	(await exportPdf(tool)).pages.map((page) => page.text).join("\n");

test("press.hyphenation.automatic", async () => {
	const values = random("press.hyphenation.automatic");
	const tool = await openFile(repeated(values, values.pick(WORDS)));
	const before = textsIn(tool);
	await tool.run("layout.hyphenation", { mode: "automatic" });
	expect(textsIn(tool)).toEqual(before);
	expect(isOn(setting(await saveDocx(tool), "w:autoHyphenation"))).toBe(true);
	expect(await pdfText(tool)).toMatch(HYPHEN);
	await tool.run("layout.hyphenation", { mode: "none" });
	expect(await pdfText(tool)).not.toMatch(HYPHEN);
});

test("press.hyphenation.manual", async () => {
	const values = random("press.hyphenation.manual");
	const text = values.pick(WORDS);
	const tool = await openFile(repeated(values, text));
	const before = textAt(tool, 1);
	await place(tool, 1);
	const offered = (await tool.run("layout.hyphenate-manually", { answers: ["yes", "no"] })) as {
		readonly paragraph: number;
		readonly offset: number;
		readonly word: string;
	}[];
	expect(offered.length).toBeGreaterThanOrEqual(2);
	const [first] = offered;
	expect(first?.word.replaceAll("-", "")).toBe(text);
	expect(first?.word.split("-").length).toBeGreaterThanOrEqual(3);
	const after = textAt(tool, 1);
	expect(after.replaceAll("\u00AD", "")).toBe(before);
	expect(after).toHaveLength(before.length + 1);
	const start = first?.offset ?? 0;
	expect(after.indexOf("\u00AD")).toBeGreaterThan(start);
	expect(after.indexOf("\u00AD")).toBeLessThan(start + text.length);
	expect(descendants((await saveDocx(tool)).document, "w:softHyphen")).toHaveLength(1);
});

test("press.hyphenation.capitals", async () => {
	const values = random("press.hyphenation.capitals");
	const tool = await openFile(repeated(values, values.pick(CAPITALS)));
	await tool.run("layout.hyphenation", { mode: "automatic" });
	expect(await pdfText(tool)).toMatch(HYPHEN);
	const limit = values.int(2, 5);
	await tool.run("layout.hyphenation-options", { automatic: true, capitals: false, limit });
	const saved = await saveDocx(tool);
	expect(isOn(setting(saved, "w:autoHyphenation"))).toBe(true);
	expect(isOn(setting(saved, "w:doNotHyphenateCaps"))).toBe(true);
	expect(numberAt(setting(saved, "w:consecutiveHyphenLimit"), "w:val")).toBe(limit);
	expect(await pdfText(tool)).not.toMatch(HYPHEN);
});

test("press.hyphenation.typed", async () => {
	const values = random("press.hyphenation.typed");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const at = line.word(1, values.int(2, 6)).start + values.int(2, 4);
	const tool = await openFile(line.file);
	await place(tool, 1, at);
	await tool.run("layout.optional-hyphen");
	await tool.run("layout.non-breaking-hyphen");
	expect(textAt(tool, 1)).toBe(`${text.slice(0, at)}\u00AD\u2011${text.slice(at)}`);
	const { document } = await saveDocx(tool);
	expect(descendants(document, "w:softHyphen")).toHaveLength(1);
	expect(descendants(document, "w:noBreakHyphen")).toHaveLength(1);
});

test("press.hyphenation.disabled", async () => {
	const tool = await openFixture("fox.docx");
	await tool.run("view.draft");
	expectDisabled(tool, [
		"layout.hyphenation",
		"layout.hyphenate-manually",
		"layout.hyphenation-options",
	]);
	await tool.run("layout.hyphenation", { mode: "automatic" }).catch(() => undefined);
	expect(tool.state().document.hyphenation.automatic).toBe(false);
});

test("press.hyphenation.settings", async () => {
	const tool = await openFixture("report.docx");
	await expectSettings(tool, "press.hyphenation");
});
