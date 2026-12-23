import { strToU8, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";
import { formattingMarksAction, marksOfLine } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const COMMAND = "view.formatting-marks";
const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const MAIN = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

function openBody(body: string): Promise<void> {
	const parts = {
		"[Content_Types].xml": `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="${MAIN}"/></Types>`,
		"_rels/.rels": `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`,
		"word/document.xml": `<w:document xmlns:w="${WORD}"><w:body>${body}</w:body></w:document>`,
	};
	const entries = Object.entries(parts).map(([path, xml]) => [path, strToU8(xml)] as const);
	return session.open([{ name: "marks.docx", bytes: zipSync(Object.fromEntries(entries)) }]);
}

/** The marks of every line of the document, from its first page on. */
function marks() {
	return currentLayout().pages.flatMap(({ lines }) => lines.map(marksOfLine));
}

function symbols(): string[] {
	return marks().map(({ characters }) => characters.map(({ symbol }) => symbol).join(""));
}

test("The button and the menu item switch the marks, which start hidden in each session", async () => {
	const action = () => formattingMarksAction(session, session.state());
	expect(action()).toMatchObject({ checked: false, disabled: false });
	await session.run(COMMAND);
	expect(action().checked).toBe(true);
	expect(session.state().pressed).toContain("Show Formatting Marks");
	session = await createSession();
	expect(session.state().formattingMarks).toBe(false);
});

test("Anything but true or false is a problem and changes nothing", async () => {
	await session.run(COMMAND, { on: true });
	await expect(session.run(COMMAND, { on: "no" })).rejects.toThrow("on must be true or false.");
	expect(session.state().formattingMarks).toBe(true);
});

test("Only a paragraph's last line ends with its mark, and a cell's last one with the cell's", async () => {
	const cell = "<w:tbl><w:tr><w:tc><w:p/><w:p/></w:tc></w:tr></w:tbl>";
	await openBody(`<w:p><w:r><w:t>a b</w:t><w:br/><w:t>c</w:t></w:r></w:p>${cell}<w:p/>`);
	await session.run(COMMAND);
	expect(symbols()).toEqual(["·↵", "¶", "¶", "¤", "¶"]);
});

test("Page and section breaks are named, the section's by how the next one starts", async () => {
	const section = '<w:pPr><w:sectPr><w:type w:val="continuous"/></w:sectPr></w:pPr>';
	const page = '<w:p><w:r><w:t>a</w:t><w:br w:type="page"/></w:r></w:p>';
	const last = '<w:sectPr><w:type w:val="oddPage"/></w:sectPr>';
	await openBody(`${page}<w:p>${section}<w:r><w:t>b</w:t></w:r></w:p><w:p/>${last}`);
	await session.run(COMMAND);
	expect(marks().map(({ breaks }) => breaks.map(({ name }) => name))).toEqual([
		["Page Break"],
		["Section Break (Odd Page)"],
		[],
	]);
	expect(symbols()).toEqual(["¶", "¶", "¶"]);
});

test("Hidden text and optional hyphens take room only while the marks show", async () => {
	const hidden = "<w:r><w:rPr><w:vanish/></w:rPr><w:t>secret</w:t></w:r>";
	await openBody(`<w:p><w:r><w:t>co</w:t><w:softHyphen/><w:t>op</w:t></w:r>${hidden}</w:p>`);
	const width = () => currentLayout().pages[0]?.lines[0]?.box.line.width ?? 0;
	const before = width();
	await session.run(COMMAND);
	const { characters, hidden: covered } = marks()[0] ?? { characters: [], hidden: [] };
	expect(characters.map(({ symbol }) => symbol)).toEqual(["¬", "¶"]);
	expect(covered).toHaveLength(1);
	const room = (characters[0]?.width ?? 0) + (covered[0]?.width ?? 0);
	expect(width()).toBeCloseTo(before + room);
	await session.run(COMMAND);
	expect(width()).toBe(before);
});
