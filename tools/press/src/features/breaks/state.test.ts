import { strToU8, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { type BlockState, currentLayout } from "../../model/state.ts";
import { breakActions } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml";
const COMMANDS = [
	"insert.page-break",
	"layout.column-break",
	"layout.text-wrapping-break",
	"layout.section-break",
];

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

/** Opens a document with a body and one header, which the body's sections name rId1. */
function openBody(body: string): Promise<void> {
	const names = `xmlns:w="${WORD}" xmlns:r="${OFFICE}"`;
	const parts = {
		"[Content_Types].xml": `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="${TYPE}.document.main+xml"/><Override PartName="/word/header1.xml" ContentType="${TYPE}.header+xml"/></Types>`,
		"_rels/.rels": `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`,
		"word/_rels/document.xml.rels": `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/header" Target="header1.xml"/></Relationships>`,
		"word/header1.xml": `<w:hdr ${names}>${paragraph("Heading")}</w:hdr>`,
		"word/document.xml": `<w:document ${names}><w:body>${body}</w:body></w:document>`,
	};
	const entries = Object.entries(parts).map(([path, xml]) => [path, strToU8(xml)] as const);
	return session.open([{ name: "breaks.docx", bytes: zipSync(Object.fromEntries(entries)) }]);
}

function paragraph(text: string, properties = ""): string {
	return `<w:p><w:pPr>${properties}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
}

function cell(text: string, properties = ""): string {
	return `<w:tc><w:tcPr>${properties}</w:tcPr>${paragraph(text)}</w:tc>`;
}

/** The text of each paragraph of the body, and of each table the texts of its cells in rows. */
function texts() {
	const read = (blocks: readonly BlockState[]): unknown[] =>
		blocks.map((block) =>
			block.kind === "paragraph"
				? block.runs.map((run) => run.text).join("")
				: block.rows.map((row) => row.cells.flatMap(({ blocks: inside }) => read(inside))),
		);
	return read(session.state().body);
}

const TABLE = `<w:tbl><w:tr>${cell("a", '<w:vMerge w:val="restart"/>')}${cell("b")}</w:tr><w:tr>${cell("", "<w:vMerge/>")}${cell("c")}</w:tr></w:tbl>`;

test("A page break in a table splits it above the cursor's row", async () => {
	await openBody(`${TABLE}${paragraph("end")}`);
	const at = { in: { table: 1, row: 2, column: 2 }, paragraph: 1, offset: 1 };
	await session.run("text.place", at);
	await session.run("insert.page-break");
	expect(texts()).toEqual([[["a", "b"]], "\f", [["", "c"]], "end"]);
	expect(session.state().pages).toHaveLength(2);
	expect(session.state().selection.cursor).toEqual({
		in: { table: 2, row: 1, column: 2 },
		paragraph: 1,
		offset: 1,
	});
});

test("A break in a table's first row goes before the table", async () => {
	await openBody(`${paragraph("start")}${TABLE}${paragraph("end")}`);
	const at = { in: { table: 1, row: 1, column: 2 }, paragraph: 1, offset: 0 };
	await session.run("text.place", at);
	await session.run("layout.section-break", { kind: "next-page" });
	expect(texts()).toEqual(["start", "", [["a", "b"], ["c"]], "end"]);
	expect(session.state().document.sections).toMatchObject([
		{ first: 1, last: 2 },
		{ first: 3, last: 3 },
	]);
	expect(session.state().selection.cursor).toEqual(at);
});

test("The section after a break shows the header of the one before, and keeps it once they join", async () => {
	const header = '<w:headerReference w:type="default" r:id="rId1"/>';
	await openBody(`${paragraph("one two")}<w:sectPr>${header}</w:sectPr>`);
	const headers = () => session.state().texts.filter((text) => "header" in text.in).length;
	await session.run("text.place", { paragraph: 1, offset: 4 });
	await session.run("layout.section-break", { kind: "continuous" });
	expect(headers()).toBe(2);
	await session.run("text.delete", { what: "character-before" });
	expect(texts()).toEqual(["one two"]);
	expect(session.state().document.sections).toHaveLength(1);
	expect(headers()).toBe(1);
});

test("A continuous break makes the columns before it end level", async () => {
	const lines = Array.from({ length: 6 }, (_, at) => paragraph(`line ${at}`)).join("");
	await openBody(`${lines}<w:sectPr><w:cols w:num="2"/></w:sectPr>`);
	const lefts = () => currentLayout().pages[0]?.lines.map((line) => Math.round(line.left)) ?? [];
	expect(new Set(lefts()).size).toBe(1);
	await session.run("text.place", { paragraph: 6, offset: 6 });
	await session.run("layout.section-break", { kind: "continuous" });
	const [first, , , fourth] = lefts();
	expect(lefts().slice(0, 6)).toEqual([first, first, first, fourth, fourth, fourth]);
	expect(fourth).not.toBe(first);
	const tops = currentLayout().pages[0]?.lines.map((line) => line.top) ?? [];
	expect(tops[6]).toBeGreaterThan(Math.max(...tops.slice(0, 6)));
});

test("A section break without one of its kinds is a problem and changes nothing", async () => {
	for (const kind of [undefined, null, "new-page", 1e9]) {
		await expect(session.run("layout.section-break", { kind })).rejects.toThrow("kind must be one");
	}
	expect(session.state().document.sections).toHaveLength(1);
	expect(session.state().undo).toEqual([]);
});

test("No break can be made while Viewing", async () => {
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().disabled).toEqual(expect.arrayContaining(COMMANDS));
	expect(breakActions(session, session.state()).menu.disabled).toBe(true);
});
