import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentDocument } from "../../model/document.ts";
import { parseXml } from "../../model/parse-xml.ts";
import { currentLayout } from "../../model/state.ts";
import { readStory } from "../../model/stories.ts";
import { floatingTables } from "../../model/table-float.ts";
import { findChild } from "../../model/xml.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

function tables() {
	return session.state().body.flatMap((block) => (block.kind === "table" ? [block] : []));
}

function table() {
	const [first] = tables();
	if (first === undefined) throw new Error("There is no table");
	return first;
}

const widths = () => table().rows[0]?.cells.map(({ width }) => Math.round(width)) ?? [];
const heights = () => table().rows.map(({ height }) => Math.round(height));
const settings = () => findChild(currentDocument().body.tables[0]?.element, "w:tblPr");
const kinds = () => session.state().body.map(({ kind }) => kind);

const placeIn = (row: number, column: number) =>
	session.run("text.place", { in: { table: 1, row, column } });

/** Types paragraphs after the table, and puts the cursor back in it. */
async function typeAfter(paragraphs: number, text: string): Promise<void> {
	await session.run("text.place", { paragraph: 1 });
	for (let count = 0; count < paragraphs; count += 1) {
		await session.run("text.type", { text: `${text}\n` });
	}
	await placeIn(1, 1);
}

/** The lines of the body's own text that overlap the table on its page. */
function linesOverTable() {
	const layout = currentLayout();
	const [placed] = layout.tables.values();
	if (placed === undefined) return [];
	const { page, left, top, frame } = placed;
	const bottom = top + table().rows.reduce((sum, { height }) => sum + height, 0);
	const lines = layout.pages[page]?.body.lines ?? [];
	return lines.filter(({ box, left: column, top: at }) => {
		const isOwn = box.block.story.where === null && box.line.width > 0;
		const isBeside = at + box.height <= top || at >= bottom;
		return isOwn && !isBeside && column + box.line.left < left + frame.width;
	});
}

beforeEach(async () => {
	session = await createSession();
	await session.run("table.insert", { columns: 3, rows: 3, columnWidth: 100 });
});

test("Takes a table out of the text, which goes round it", async () => {
	await typeAfter(
		12,
		"Text that is long enough to fill more than one line of the page. ".repeat(3),
	);
	expect(table().wrapping).toBe("none");
	await session.run("table.move", { left: 72, top: 200 });
	expect(table()).toMatchObject({ wrapping: "around", left: 72, top: 200, page: 1 });
	expect(linesOverTable()).toEqual([]);
	expect(kinds()[0]).toBe("table");
	expect(session.state().undo[0]).toBe("Move Table");
	await session.run("edit.undo");
	expect(table()).toMatchObject({ wrapping: "none", top: 72 });
});

test("Moves a table to a page by anchoring it to a paragraph there", async () => {
	await typeAfter(70, "A line of text.");
	await session.run("text.place", { in: { table: 1, row: 2, column: 2 } });
	await session.run("table.move", { left: 100, top: 300, page: 2 });
	expect(table()).toMatchObject({ page: 2, left: 100, top: 300 });
	expect(kinds().indexOf("table")).toBeGreaterThan(20);
	expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 2, column: 2 });
	await session.run("table.move", { left: 100, top: 300, page: 1 });
	expect(table()).toMatchObject({ page: 1, left: 100, top: 300 });
});

test("Follows the cursor's table past another one", async () => {
	await typeAfter(70, "A line of text.");
	await session.run("text.place", { paragraph: 71 });
	await session.run("table.insert", { columns: 1, rows: 1 });
	await placeIn(1, 1);
	await session.run("table.move", { left: 80, top: 90, page: 2 });
	const cursor = session.state().selection.cursor?.in;
	const at = cursor !== null && cursor !== undefined && "table" in cursor ? cursor.table : 0;
	expect(tables()[at - 1]?.rows).toHaveLength(3);
});

test("Keeps a table on its page, and one higher than that in the text", async () => {
	await session.run("table.move", { left: 5000, top: 0 }).catch(() => undefined);
	expect(table().wrapping).toBe("none");
	await session.run("table.move", { left: 500, top: 840 });
	expect(table().left).toBeCloseTo(595.3 - 300, 0);
	expect(table().top + heights().reduce((sum, height) => sum + height, 0)).toBeLessThan(845);
	await session.run("table.size", { height: 2000 });
	expect(table()).toMatchObject({ wrapping: "around", top: 72 });
});

test("Sizes a table in proportion from its top-left corner", async () => {
	await session.run("table.size", { width: 150, lockAspectRatio: true });
	expect(widths()).toEqual([50, 50, 50]);
	await session.run("table.size", { height: 120 });
	expect(heights()).toEqual([40, 40, 40]);
	await session.run("table.size", { width: 300, lockAspectRatio: true });
	expect(heights()).toEqual([80, 80, 80]);
	await session.run("table.size", { width: 0, height: 0 });
	expect(Math.min(...widths())).toBeGreaterThanOrEqual(10);
	expect(Math.min(...heights())).toBeGreaterThan(10);
});

test("Drags the borders between columns and the left edge", async () => {
	const { left } = table();
	await session.run("table.move-border", { border: "column", index: 1, by: 500 });
	expect(widths()).toEqual([189, 11, 100]);
	await session.run("table.move-border", { border: "column", index: 3, by: 40 });
	expect(widths()).toEqual([189, 11, 140]);
	await session.run("table.move-border", { border: "column", index: 0, by: 30 });
	expect(widths()).toEqual([159, 11, 140]);
	expect(table().left).toBeCloseTo(left + 30, 1);
	await session.run("table.move", { left: 100, top: 100 });
	await session.run("table.move-border", { border: "column", index: 0, by: -20 });
	expect(table()).toMatchObject({ left: 80, top: 100 });
	expect(widths()).toEqual([179, 11, 140]);
});

test("Leaves out what bad arguments ask for", async () => {
	const before = JSON.stringify(session.state().body);
	const bad: [string, Record<string, unknown>][] = [
		["table.move", {}],
		["table.move", { left: 10, top: 10, page: 9 }],
		["table.move", { left: 1e9, top: 10 }],
		["table.size", { width: -1 }],
		["table.size", { height: Number.NaN }],
		["table.move-border", { border: "column", index: 4, by: 10 }],
		["table.move-border", { border: "row", index: 0, by: 10 }],
		["table.move-border", { border: "side", index: 1, by: 10 }],
	];
	for (const [command, args] of bad) await expect(session.run(command, args)).rejects.toThrow();
	expect(JSON.stringify(session.state().body)).toBe(before);
	await session.run("text.place", { paragraph: 1 });
	expect(session.state().disabled).toEqual(
		expect.arrayContaining(["table.move", "table.size", "table.move-border"]),
	);
});

test("Saves the place on the page, and the lower part of a split table stays in the text", async () => {
	await session.run("table.move", { left: 100, top: 150 });
	expect(findChild(settings(), "w:tblpPr")?.attributes).toMatchObject({
		...{ "w:horzAnchor": "page", "w:vertAnchor": "page" },
		...{ "w:tblpX": "2000", "w:tblpY": "3000" },
	});
	await placeIn(2, 1);
	await session.run("table.split");
	expect(tables().map(({ wrapping }) => wrapping)).toEqual(["around", "none"]);
});

test("Keeps the marks of footnotes in a floating table", async () => {
	await session.run("note.insert-footnote");
	await placeIn(1, 1);
	await session.run("table.move", { left: 100, top: 150 });
	expect(session.state().footnotes).toHaveLength(1);
	expect(currentLayout().pages[0]?.notes).toHaveLength(1);
});

test("Opens a file whose floating tables are nested deeper than they are laid out", async () => {
	const float = '<w:tblPr><w:tblpPr w:tblpX="1e9" w:tblpY="x"/></w:tblPr>';
	const nest = (inside: string) =>
		`<w:tbl>${float}<w:tr><w:tc>${inside}<w:p><w:r><w:t>a</w:t></w:r></w:p></w:tc></w:tr></w:tbl>`;
	const whole = Array.from({ length: 40 }).reduce<string>(nest, "");
	const root = parseXml(
		new TextEncoder().encode(`<w:body xmlns:w="urn:w">${whole}<w:p/></w:body>`),
	);
	const plain = { where: null, part: "", tableStyle: undefined, automatic: undefined };
	const story = readStory({ ...plain, trail: [root] });
	const anchored = floatingTables([story]);
	expect([...anchored.values()].flat()).toHaveLength(9);
	expect([...anchored.values()].flat()[0]?.float).toMatchObject({
		horizontal: { from: "column", offset: 5e7 },
		vertical: { from: "margin", offset: 0 },
	});
});
