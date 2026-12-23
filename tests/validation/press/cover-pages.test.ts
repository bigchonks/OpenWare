import { expect, test } from "vitest";
import {
	descendants,
	expectCursor,
	expectNear,
	find,
	firstOnPage,
	makeDocument,
	makeLine,
	makeShapes,
	newDocument,
	objectNamed,
	openFile,
	type Press,
	paragraphAt,
	paragraphsIn,
	place,
	placeAtEnd,
	random,
	saveDocx,
	selectText,
	TOLERANCE,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import { coverPages, startsAtZero, textsOnPage } from "./support-styles.ts";

const [TITLE, SUBTITLE, DATE] = ["[Document title]", "[Document subtitle]", "[Date]"];
const cover = (tool: Press, design: string) => tool.run("insert.cover-page", { design });

/** The number of the body paragraph that holds `text` and nothing else but a page break. */
function paragraphOf(tool: Press, text: string): number {
	const found = textsIn(tool).findIndex((each) => each.replaceAll("\f", "") === text);
	if (found < 0) throw new Error(`No paragraph reads ${text}: ${textsIn(tool).join(" | ")}`);
	return found + 1;
}

test("press.cover-pages.insert", async () => {
	const tool = await newDocument();
	await cover(tool, "Margin Bar");
	expect(tool.state().pages).toHaveLength(2);
	expect(textsOnPage(tool, 1)).toEqual([TITLE, SUBTITLE, "Guest", DATE]);
	const bars = tool.state().objects.filter((object) => object.page === 1);
	expect(bars).toHaveLength(1);
	expectNear(bars[0]?.width, 36, TOLERANCE.length, "the rectangle's width");
	expect(bars[0]?.fill.colour?.theme).toBe("Accent 1");
	const docx = await saveDocx(tool);
	const [control] = coverPages(docx);
	expect(control, "the Cover Pages control").toBeDefined();
	expect(find(docx.document, "w:body")?.children[0]).toBe(control);
	const breaks = descendants(control, "w:br").map((each) => each.attributes["w:type"]);
	expect(breaks).toContain("page");
});

test("press.cover-pages.properties", async () => {
	const values = random("press.cover-pages.properties");
	const line = makeLine(values);
	const [title, author, header] = [word(values), word(values), word(values)];
	const bytes = writeDocx({ ...line.spec, title, author, page: { header } });
	const tool = await openFile({ name: line.file.name, bytes });
	await placeAtEnd(tool, 1);
	await cover(tool, "Centred");
	expect(textsOnPage(tool, 1)).toEqual([title, SUBTITLE, author, DATE]);
	expect(textsOnPage(tool, 2)).toEqual([line.paragraph(1).text]);
	expect(textsIn(tool, { header: "first", section: 1 })).toEqual([""]);
	expect(textsIn(tool, { header: "primary", section: 1 })).toEqual([header]);
	const docx = await saveDocx(tool);
	expect(docx.sections[0]?.firstPageDiffers).toBe(true);
	expect(startsAtZero(docx)).toBe(true);
});

test("press.cover-pages.change", async () => {
	const values = random("press.cover-pages.change");
	const title = `${word(values)} report`;
	const tool = await newDocument();
	await cover(tool, "Headline");
	await selectText(tool, paragraphOf(tool, TITLE ?? ""), TITLE ?? "");
	await tool.run("text.type", { text: title });
	await cover(tool, "Frame");
	expect(tool.state().pages).toHaveLength(2);
	expect(coverPages(await saveDocx(tool))).toHaveLength(1);
	const shown = paragraphAt(tool, paragraphOf(tool, title));
	expect(shown).toMatchObject({ page: 1, align: "centre" });
	for (const run of shown.runs.filter((each) => each.text !== "\f")) {
		expect(run).toMatchObject({ size: 38, colour: { theme: "Accent 1" } });
	}
	const { objects } = tool.state();
	expect(objects).toHaveLength(1);
	expect(objects[0]).toMatchObject({ page: 1, fill: { kind: "none" } });
	expectNear(objects[0]?.line.width, 3, TOLERANCE.length, "the outline's width");
});

test("press.cover-pages.remove", async () => {
	const report = makeDocument(random("press.cover-pages.remove"));
	const tool = await openFile(report.file);
	await cover(tool, "Full Page");
	expect(tool.state().pages).toHaveLength(2);
	expect(tool.state().objects).toHaveLength(1);
	await tool.run("insert.remove-cover-page");
	const { document, body, objects, pages, undo } = tool.state();
	expect(pages).toHaveLength(1);
	expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	expect(objects).toEqual([]);
	await tool.run("insert.remove-cover-page");
	expect(tool.state()).toMatchObject({ document, body, objects, undo });
	const docx = await saveDocx(tool);
	expect(coverPages(docx)).toEqual([]);
	expect(docx.sections[0]?.firstPageDiffers).toBe(false);
	expect(startsAtZero(docx)).toBe(false);
});

test("press.cover-pages.blank-page", async () => {
	const values = random("press.cover-pages.blank-page");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const { start } = line.word(1, values.int(2, 6));
	const tool = await openFile(line.file);
	await place(tool, 1, start);
	await tool.run("insert.blank-page");
	expect(tool.state().pages).toHaveLength(3);
	expect(textsIn(tool)).toEqual([`${text.slice(0, start)}\f`, "\f", text.slice(start)]);
	expect(firstOnPage(tool, 3)).toBe(3);
	const { cursor, page } = tool.state().selection;
	expect(cursor).toMatchObject({ in: null, paragraph: 2 });
	expect(page).toBe(2);
});

test("press.cover-pages.disabled", async () => {
	const shapes = makeShapes(random("press.cover-pages.disabled"));
	const inside = { object: "Text Box 3" };
	const tool = await openFile(shapes.file);
	await place(tool, 1, 0, inside);
	expectCursor(tool, 1, 0, inside);
	expect(tool.state().disabled).toContain("insert.blank-page");
	await tool.run("insert.blank-page").catch(() => undefined);
	expect(tool.state().pages).toHaveLength(1);
	expect(paragraphsIn(tool)).toHaveLength(1);
	await cover(tool, "Ruled");
	expect(coverPages(await saveDocx(tool))).toHaveLength(1);
	expect(textsIn(tool, inside)).toEqual([shapes.note]);
	expect(objectNamed(tool, "Text Box 3").page).toBe(2);
});
