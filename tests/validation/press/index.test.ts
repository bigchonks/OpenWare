import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	type InlineSpec,
	type MadeChapters,
	makeChapters,
	openFile,
	paragraphAt,
	place,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	selectText,
	stylesIn,
	textAt,
	textsIn,
	writeDocx,
} from "./support.ts";
import {
	Cast,
	codesOf,
	codeWithTabs,
	indexEntries,
	insertAfter,
	mark,
	pagesTo,
} from "./support-sources.ts";

const MARK = "reference.mark-index-entry";
const EMPTY = "No index entries found.";

/** `chapters` with a bookmark from the start of one paragraph to the end of a later one. */
function withBookmark(chapters: MadeChapters, name: string, from: number, to: number) {
	const start: InlineSpec = { xml: `<w:bookmarkStart w:id="70" w:name="${name}"/>` };
	const end: InlineSpec = { xml: '<w:bookmarkEnd w:id="70"/>' };
	const blocks = chapters.spec.blocks.map((block, index) => {
		const {
			text,
			style,
			pageBreakBefore = false,
		} = {
			...chapters.paragraph(index + 1),
			...(typeof block === "object" && "pageBreakBefore" in block ? block : {}),
		};
		const inlines = [...(index + 1 === from ? [start] : []), String(text)];
		return { text: [...inlines, ...(index + 1 === to ? [end] : [])], style, pageBreakBefore };
	});
	return { name: chapters.file.name, bytes: writeDocx({ blocks }) };
}

test("press.index.mark-all", async () => {
	const values = random("press.index.mark-all");
	const chapters = makeChapters(values, values.int(4, 6));
	const { count, shared } = chapters;
	const last = 4 * count;
	const texts = chapters.paragraphs.map((paragraph) => paragraph.text);
	const tool = await openFile(chapters.file);
	expect(await mark(tool, MARK, { paragraph: 3, text: shared }, { all: true })).toBe(count);
	expect(textsIn(tool)).toEqual(texts);
	await insertAfter(tool, last, "reference.index");
	expect(textsIn(tool).slice(0, last)).toEqual(texts);
	expect(indexEntries(tool)).toEqual([["Index 1", `${shared}, ${pagesTo(count)}`]]);
	expect(tool.state().pages).toHaveLength(count);
});

test("press.index.saved", async () => {
	const values = random("press.index.saved");
	const chapters = makeChapters(values, 3);
	const { shared } = chapters;
	const tool = await openFile(chapters.file);
	await mark(tool, MARK, { paragraph: 3, text: shared });
	await insertAfter(tool, 12, "reference.index");
	const docx = await saveDocx(tool);
	expect(codesOf(docx, "XE")).toEqual([`XE "${shared}"`]);
	expect(codesOf(docx, "INDEX")).toEqual(['INDEX \\c "2" \\z "2057"']);
	const [index, end] = docx.sections.slice(-2);
	expect(index).toMatchObject({ type: "continuous", columns: 2 });
	expect(textsIn(docx).slice((index?.first ?? 0) - 1, index?.last)).toContain(`${shared}, 1`);
	expect(end?.type).toBe("continuous");
	expect(textAt(docx, end?.first ?? 0)).toBe("");
});

test("press.index.subentries", async () => {
	const values = random("press.index.subentries");
	const chapters = makeChapters(values, 3);
	const cast = new Cast(values, chapters);
	const { shared } = chapters;
	const [early = "", late = ""] = cast.sorted(2).map((each) => each.toLowerCase());
	const other = cast.next().toLowerCase();
	const reference = `See ${shared}`;
	const tool = await openFile(chapters.file);
	const entry = (paragraph: number, args: Record<string, string>) =>
		mark(tool, MARK, { paragraph, text: shared }, args);
	await entry(3, { mainEntry: shared, subentry: late });
	await entry(7, { mainEntry: shared, subentry: early });
	await entry(11, {
		...{ mainEntry: other, options: "Cross-reference", crossReference: reference },
	});
	await insertAfter(tool, 12, "reference.index");
	const inOrder = <Entry>(harbour: Entry[], quay: Entry) =>
		shared < other ? [...harbour, quay] : [quay, ...harbour];
	const indented = inOrder(
		[
			["Index 1", shared],
			["Index 2", `${early}, 2`],
			["Index 2", `${late}, 1`],
		],
		["Index 1", `${other}. ${reference}`],
	);
	expect(indexEntries(tool)).toEqual(indented);
	const after = stylesIn(tool).findLastIndex((style) => /^Index \d$/.test(style)) + 2;
	expect(textAt(tool, after)).toBe("");
	await place(tool, after);
	await tool.run("reference.index", { type: "Run-in" });
	expect(indexEntries(tool)).toEqual([
		...indented,
		...inOrder(
			[["Index 1", `${shared}: ${early}, 2; ${late}, 1`]],
			["Index 1", `${other}. ${reference}`],
		),
	]);
});

test("press.index.range", async () => {
	const values = random("press.index.range");
	const chapters = makeChapters(values, 5);
	const cast = new Cast(values, chapters);
	const { shared } = chapters;
	const [name, missing, entry] = [cast.next(), cast.next(), cast.next().toLowerCase()];
	const tool = await openFile(withBookmark(chapters, name, 5, 15));
	const at = { paragraph: 3, text: shared };
	const range = { options: "Page range" };
	await mark(tool, MARK, at, { ...range, mainEntry: entry, bookmark: name, bold: true });
	const wrong = () => mark(tool, MARK, at, { ...range, bookmark: missing });
	expect(await problemAfter(tool, wrong)).toBe(`There is no bookmark named ${missing}.`);
	await insertAfter(tool, 20, "reference.index", { rightAlign: true });
	const text = `${entry}\t2\u20134`;
	expect(indexEntries(tool)).toEqual([["Index 1", text]]);
	const line = paragraphAt(tool, stylesIn(tool).indexOf("Index 1") + 1);
	const pages = runsBetween(line, entry.length + 1, text.length);
	expect(pages.map((run) => run.bold)).not.toContain(false);
	const docx = await saveDocx(tool);
	expect(codesOf(docx, "XE")).toEqual([`XE "${entry}" \\r "${name}" \\b`]);
	expect(codeWithTabs(docx, "INDEX")).toBe('INDEX \\e "\t" \\c "2" \\z "2057"');
});

test("press.index.update", async () => {
	const values = random("press.index.update");
	const chapters = makeChapters(values, values.int(4, 6));
	const cast = new Cast(values, chapters);
	const { count, shared } = chapters;
	const [main, sub] = [cast.next(), cast.next().toLowerCase()];
	const rows = [[shared, `${main}:${sub}`]];
	const list = {
		name: `${cast.next().toLowerCase()}.docx`,
		bytes: writeDocx({ blocks: [{ rows }, ""] }),
	};
	const tool = await openFile(chapters.file);
	await insertAfter(tool, 4 * count, "reference.index");
	expect(textsIn(tool)).toContain(EMPTY);
	expect(await tool.run("reference.auto-mark", { files: [list] })).toBe(count);
	expect(textsIn(tool)).toContain(EMPTY);
	await tool.run("reference.update-index");
	expect(textsIn(tool)).not.toContain(EMPTY);
	expect(indexEntries(tool)).toEqual([
		["Index 1", main],
		["Index 2", `${sub}, ${pagesTo(count)}`],
	]);
});

test("press.index.settings", async () => {
	const chapters = makeChapters(random("press.index.settings"), 2);
	const tool = await openFile(chapters.file);
	await selectText(tool, 3, chapters.shared);
	await expectSettings(tool, "press.index");
	expect((await dialogSettings(tool, MARK)).options).toBe("Current page");
	expect(await dialogSettings(tool, "reference.index")).toMatchObject({
		...{ type: "Indented", columns: 2 },
	});
});
