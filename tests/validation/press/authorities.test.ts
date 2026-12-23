import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeChapters,
	makeLine,
	openFile,
	place,
	problemAfter,
	random,
	saveDocx,
	selectText,
	textsIn,
	writeDocx,
} from "./support.ts";
import {
	authorities,
	Cast,
	codesOf,
	insertAfter,
	mark,
	pagesTo,
	savedCodes,
} from "./support-sources.ts";

const MARK = "reference.mark-authority";
const TABLE = "reference.table-of-authorities";
const EMPTY = "No table of authorities entries found.";

/** A made-up act, such as Kovami Act 1900. */
const act = (cast: Cast) => `${cast.next()} Act ${cast.values.int(1800, 1990)}`;
/** A made-up case, such as Kovami v. Belitu. */
const suit = (cast: Cast) => `${cast.next()} v. ${cast.next()}`;

test("press.authorities.passim", async () => {
	const values = random("press.authorities.passim");
	const chapters = makeChapters(values, values.int(5, 6));
	const { count, shared } = chapters;
	const longCitation = act(new Cast(values, chapters));
	const tool = await openFile(chapters.file);
	const args = { longCitation, category: "Statutes", all: true };
	expect(await mark(tool, MARK, { paragraph: 3, text: shared }, args)).toBe(count);
	await insertAfter(tool, 4 * count, TABLE);
	expect(authorities(tool)).toEqual([
		["TOA Heading", "Statutes"],
		["Table of Authorities", `${longCitation}\tpassim`],
	]);
	await insertAfter(tool, 4 * count, TABLE, { passim: false });
	const lines = authorities(tool)
		.filter(([style]) => style === "Table of Authorities")
		.map(([, text]) => text);
	expect(lines.sort()).toEqual([`${longCitation}\t${pagesTo(count)}`, `${longCitation}\tpassim`]);
});

test("press.authorities.codes", async () => {
	const values = random("press.authorities.codes");
	const chapters = makeChapters(values, 4);
	const { shared } = chapters;
	const longCitation = act(new Cast(values, chapters));
	const tool = await openFile(chapters.file);
	const category = "Statutes";
	await mark(tool, MARK, { paragraph: 3, text: shared }, { longCitation, category });
	await mark(tool, MARK, { paragraph: 11, text: shared }, { shortCitation: shared, category });
	await insertAfter(tool, 16, TABLE, { category });
	expect(authorities(tool)).toContainEqual(["Table of Authorities", `${longCitation}\t1, 3`]);
	const docx = await saveDocx(tool);
	expect(codesOf(docx, "TA")).toEqual([
		`TA \\l "${longCitation}" \\s "${shared}" \\c 2`,
		`TA \\s "${shared}"`,
	]);
	expect(codesOf(docx, "TOA")).toEqual(['TOA \\h \\c "2" \\p']);
});

test("press.authorities.categories", async () => {
	const values = random("press.authorities.categories");
	const chapters = makeChapters(values, 4);
	const cast = new Cast(values, chapters);
	const rules = act(cast);
	const [early = "", late = ""] = [suit(cast), suit(cast)].sort();
	const tool = await openFile(chapters.file);
	const cite = (paragraph: number, citation: string, category: string) =>
		mark(
			tool,
			MARK,
			{ paragraph, text: chapters.shared },
			{ longCitation: citation, shortCitation: citation, category },
		);
	await cite(3, rules, "Statutes");
	await cite(7, late, "Cases");
	await cite(11, early, "Cases");
	await insertAfter(tool, 16, TABLE);
	expect(textsIn(tool).slice(16, 21)).toEqual([
		"Cases",
		`${early}\t3`,
		`${late}\t2`,
		"Statutes",
		`${rules}\t1`,
	]);
	const codes = await savedCodes(tool, "TOA");
	expect(codes.map((code) => code.match(/\\c "?(\d+)/)?.[1])).toEqual(["1", "2"]);
});

test("press.authorities.update", async () => {
	const values = random("press.authorities.update");
	const line = makeLine(values);
	const longCitation = suit(new Cast(values, line));
	const text = line.word(1, values.int(1, 7)).text;
	const tool = await openFile(line.file);
	await insertAfter(tool, 1, TABLE, { category: "Cases" });
	expect(textsIn(tool)).toContain(EMPTY);
	await mark(tool, MARK, { paragraph: 1, text }, { longCitation, category: "Cases" });
	expect(textsIn(tool)).toContain(EMPTY);
	await tool.run("reference.update-authorities");
	expect(textsIn(tool)).not.toContain(EMPTY);
	expect(authorities(tool)).toEqual([
		["TOA Heading", "Cases"],
		["Table of Authorities", `${longCitation}\t1`],
	]);
});

test("press.authorities.next", async () => {
	const values = random("press.authorities.next");
	const cast = new Cast(values);
	const year = `(${values.int(1700, 1999)})`;
	const name = cast.next();
	const file = {
		name: `${cast.next().toLowerCase()}.docx`,
		bytes: writeDocx({ blocks: [`We follow ${suit(cast)} ${year} here.`] }),
	};
	const tool = await openFile(file);
	await place(tool, 1);
	for (const found of ["v.", year]) {
		await tool.run("reference.next-citation");
		expect(tool.state().selection.text).toBe(found);
	}
	expect(await problemAfter(tool, () => tool.run("reference.next-citation"))).toBe(
		"There are no more citations.",
	);
	await tool.run("reference.authority-category", { category: 8, name });
	expect((await dialogSettings(tool, MARK, { category: name })).category).toBe(name);
});

test("press.authorities.settings", async () => {
	const chapters = makeChapters(random("press.authorities.settings"), 2);
	const tool = await openFile(chapters.file);
	await selectText(tool, 3, chapters.shared);
	await expectSettings(tool, "press.authorities");
	expect((await dialogSettings(tool, MARK)).category).toBe("Cases");
	expect(await dialogSettings(tool, TABLE)).toMatchObject({ category: "All", passim: true });
});
