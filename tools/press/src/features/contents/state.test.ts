import { strToU8, zipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
const NONE = "No table of contents entries found.";

/** A document file made elsewhere whose body holds `body`. */
function wordFile(body: string) {
	const parts = {
		"[Content_Types].xml": `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="${TYPE}"/></Types>`,
		"_rels/.rels": `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`,
		"word/document.xml": `<w:document xmlns:w="${WORD}"><w:body>${body}<w:sectPr/></w:body></w:document>`,
	};
	const entries = Object.entries(parts).map(([path, xml]) => [path, strToU8(xml)] as const);
	return { name: "made.docx", bytes: zipSync(Object.fromEntries(entries)) };
}

const run = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const mark = (type: string, more = "") => `<w:r><w:fldChar w:fldCharType="${type}"${more}/></w:r>`;
const code = (text: string) =>
	`<w:r><w:instrText xml:space="preserve"> ${text} </w:instrText></w:r>`;
const field = (text: string, more = "") => mark("begin", more) + code(text) + mark("separate");
const heading = (text: string, level: number) =>
	`<w:p><w:pPr><w:outlineLvl w:val="${level - 1}"/></w:pPr>${run(text)}</w:p>`;
const HEADINGS = heading("One", 1) + heading("Two", 2) + heading("Three", 3);

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

function texts(): string[] {
	return session
		.state()
		.body.flatMap((block) =>
			block.kind === "paragraph" ? [block.runs.map((each) => each.text).join("")] : [],
		);
}

async function typeHeadings(): Promise<void> {
	await session.run("text.type", { text: "One\nText\nTwo\nEnd" });
	for (const [paragraph, level] of [
		[1, 1],
		[3, 2],
	]) {
		await session.run("text.place", { paragraph, offset: 0 });
		await session.run("reference.add-text", { level });
	}
}

describe("inserting a table of contents", () => {
	it("splits the paragraph it is put inside", async () => {
		await session.run("text.type", { text: "Before after" });
		await session.run("text.place", { paragraph: 1, offset: 6 });
		await session.run("reference.contents");
		expect(texts()).toEqual(["Before", "Contents", NONE, " after"]);
		expect(session.state().selection.cursor).toMatchObject({ paragraph: 2, offset: 0 });
	});

	it("takes the place of the table that the cursor is in, and is one step to undo", async () => {
		await typeHeadings();
		await session.run("text.place", { paragraph: 1, offset: 0 });
		await session.run("reference.contents");
		const before = texts();
		await session.run("reference.contents", { design: "Automatic Table 2" });
		expect(texts()).toEqual(["Table of Contents", ...before.slice(1)]);
		await session.run("edit.undo");
		expect(texts()).toEqual(before);
		await session.run("edit.undo");
		expect(texts()).toEqual(["One", "Text", "Two", "End"]);
	});

	it("lists its field and those of its page numbers in the state", async () => {
		await typeHeadings();
		await session.run("text.place", { paragraph: 1, offset: 0 });
		await session.run("reference.contents");
		const [table, ...pages] = session.state().fields;
		expect(table).toMatchObject({ paragraph: 2, start: 0, to: 3, end: 5 });
		expect(table?.result).toBe("One\t1\nTwo\t1");
		expect(pages.map(({ paragraph, result }) => [paragraph, result])).toEqual([
			[2, "1"],
			[3, "1"],
		]);
	});

	it("goes into a cell of a table, which keeps a paragraph once it is removed", async () => {
		await session.run("table.insert", { columns: 2, rows: 1 });
		await session.run("text.place", { in: { table: 1, row: 1, column: 2 } });
		await session.run("reference.contents");
		expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 1, column: 2 });
		await session.run("reference.remove-contents");
		await session.run("text.type", { text: "Still here" });
		expect(session.state().problem).toBeNull();
	});

	it("refuses a design and a level that are none", async () => {
		const before = texts();
		await expect(session.run("reference.contents", { design: "Fancy" })).rejects.toThrow();
		await expect(session.run("reference.add-text", { level: 4 })).rejects.toThrow();
		await expect(session.run("reference.add-text")).rejects.toThrow();
		expect(texts()).toEqual(before);
	});
});

describe("a manual table", () => {
	it("has its titles replaced by typing, the first at once and others with the cursor in them", async () => {
		await session.run("reference.contents", { design: "Manual Table" });
		await session.run("text.type", { text: "Start" });
		await session.run("text.place", { paragraph: 3, offset: 4 });
		await session.run("text.type", { text: "N" });
		await session.run("text.type", { text: "ext" });
		expect(texts().slice(1, 4)).toEqual(["Start\t1", "Next\t2", "Type chapter title (level 3)\t3"]);
	});

	it("has nothing to update", async () => {
		await session.run("reference.contents", { design: "Manual Table" });
		await expect(session.run("reference.update-contents")).rejects.toThrow(
			"There is no table of contents to update.",
		);
	});
});

describe("a table of contents made elsewhere", () => {
	it("is built again from the levels its field names, with the text around the field kept", async () => {
		const body = `<w:p>${run("See ")}${field('TOC \\o "1-3" \\u')}${run("Old")}</w:p><w:p>${run("Older")}${mark("end")}${run(" done")}</w:p>`;
		await session.open([wordFile(body.replace("1-3", "2-3") + HEADINGS)]);
		await session.run("text.place", { paragraph: 5, offset: 2 });
		await session.run("reference.update-contents", { what: "Update entire table" });
		expect(texts()).toEqual(["See ", "Two\t1", "Three\t1", " done", "One", "Two", "Three"]);
		expect(session.state().links).toEqual([]);
		expect(session.state().selection.cursor).toMatchObject({ paragraph: 7, offset: 2 });
	});

	it("keeps the end of a section when it is removed", async () => {
		const body = `<w:p>${field('TOC \\o "1-3"')}${run("Old")}</w:p><w:p><w:pPr><w:sectPr/></w:pPr>${mark("end")}</w:p>`;
		await session.open([wordFile(body + HEADINGS)]);
		expect(session.state().document.sections).toHaveLength(2);
		await session.run("reference.remove-contents");
		expect(texts()).toEqual(["", "One", "Two", "Three"]);
		expect(session.state().document.sections).toHaveLength(2);
	});

	it("stays as it is while its field is locked", async () => {
		const body = `<w:p>${field('TOC \\o "1-3" \\u', ' w:fldLock="1"')}${run("Old")}${mark("end")}</w:p>`;
		await session.open([wordFile(body + HEADINGS)]);
		await session.run("reference.update-contents", { what: "Update entire table" });
		expect(texts()[0]).toBe("Old");
		expect(session.state().undo).toEqual([]);
	});

	it("is not a list of captions", async () => {
		const body = `<w:p>${field('TOC \\c "Figure"')}${run("Old")}${mark("end")}</w:p>`;
		await session.open([wordFile(body + HEADINGS)]);
		expect(session.state().disabled).toContain("reference.remove-contents");
	});
});

it("reads a field in the code of another as a part of that code", async () => {
	const inner = field("PAGE") + run("1") + mark("end");
	const body = `<w:p>${mark("begin")}${code("= ")}${inner}${code("+ 1")}${mark("separate")}${run("2")}${mark("end")}<w:fldSimple w:instr=" AUTHOR ">${run("Sam")}</w:fldSimple></w:p>`;
	await session.open([wordFile(body)]);
	expect(session.state().fields.map(({ code: read, result }) => [read, result])).toEqual([
		["=  {PAGE} + 1", "2"],
		["AUTHOR", "Sam"],
	]);
});

it("has its commands disabled where they do not apply", async () => {
	expect(session.state().disabled).toContain("reference.remove-contents");
	await session.run("header.edit");
	const inHeader = session.state().disabled;
	expect(inHeader).toEqual(
		expect.arrayContaining(["reference.add-text", "reference.update-contents"]),
	);
	expect(inHeader).not.toContain("reference.contents");
	await session.run("header.close");
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().disabled).toContain("reference.contents");
});
