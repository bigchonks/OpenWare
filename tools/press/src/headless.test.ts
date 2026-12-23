import { strToU8, zipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "./headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const MAIN = "application/vnd.openxmlformats-officedocument.wordprocessingml";

/** A document file whose body holds `body`, with one list, the list 1. */
function wordFile(name: string, body: string) {
	const parts = {
		"[Content_Types].xml": `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="${MAIN}.document.main+xml"/><Override PartName="/word/numbering.xml" ContentType="${MAIN}.numbering+xml"/></Types>`,
		"_rels/.rels": `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`,
		"word/_rels/document.xml.rels": `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/numbering" Target="numbering.xml"/></Relationships>`,
		"word/numbering.xml": `<w:numbering xmlns:w="${WORD}"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
		"word/document.xml": `<w:document xmlns:w="${WORD}"><w:body>${body}<w:sectPr/></w:body></w:document>`,
	};
	const entries = Object.entries(parts).map(([path, xml]) => [path, strToU8(xml)] as const);
	return { name, bytes: zipSync(Object.fromEntries(entries)) };
}

function paragraph(text: string, properties = ""): string {
	return `<w:p><w:pPr>${properties}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
}

const LISTED = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>';
const CELL = (text: string) => `<w:tc>${paragraph(text)}</w:tc>`;
const TABLE = `<w:tbl><w:tr>${CELL("Region")}${CELL("Q1")}</w:tr><w:tr>${CELL("North")}${CELL("10")}</w:tr></w:tbl>`;
const FOX = wordFile("fox.docx", paragraph("The quick brown fox jumps over the lazy dog."));
const REPORT = wordFile(
	"report.docx",
	[paragraph("North", LISTED), paragraph("South", LISTED), TABLE, paragraph("End")].join(""),
);

/** The texts of the body's paragraphs, those of its tables left out. */
function paragraphs(session: Session): string[] {
	const { body } = session.state();
	return body.flatMap((block) =>
		block.kind === "paragraph" ? [block.runs.map((run) => run.text).join("")] : [],
	);
}

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

describe("a new session", () => {
	it("starts with an empty Document1", () => {
		const state = session.state();
		expect(state.document.name).toBe("Document1");
		expect(paragraphs(session)).toEqual([""]);
		expect(state.status).toBe("Page 1 of 1");
	});
});

describe("typing", () => {
	it("joins the letters of a word into one change", async () => {
		for (const text of ["P", "l", "a", "n"]) await session.run("text.type", { text });
		expect(paragraphs(session)).toEqual(["Plan"]);
		expect(session.state().undo).toHaveLength(1);
		await session.run("edit.undo");
		expect(paragraphs(session)).toEqual([""]);
		await session.run("edit.redo");
		expect(paragraphs(session)).toEqual(["Plan"]);
	});

	it("replaces what is selected and splits paragraphs", async () => {
		await session.open([FOX]);
		await session.run("text.select", { start: 4, end: 9 });
		await session.run("text.type", { text: "slow\nred" });
		expect(paragraphs(session)).toEqual(["The slow", "red brown fox jumps over the lazy dog."]);
	});

	it("ends a list with Enter in an empty item", async () => {
		await session.open([REPORT]);
		await session.run("text.place", { paragraph: 2, offset: 5 });
		await session.run("text.type", { text: "\n" });
		await session.run("text.type", { text: "\n" });
		expect(session.state().body[1]).toMatchObject({
			runs: [{ text: "South" }],
			list: { label: "2." },
		});
		expect(session.state().body[2]).toMatchObject({ runs: [], list: null });
	});

	it("goes to the next cell of a table with Tab", async () => {
		await session.open([REPORT]);
		await session.run("text.place", { in: { table: 1, row: 1, column: 2 } });
		await session.run("text.type", { text: "\t" });
		expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 2, column: 1 });
		expect(session.state().selection.text).toBe("North");
	});

	it("changes nothing while Viewing", async () => {
		await session.run("tracking.mode", { mode: "Viewing" });
		await session.run("text.type", { text: "Plan" });
		expect(paragraphs(session)).toEqual([""]);
		expect(session.state().disabled).toContain("text.type");
	});
});

describe("undoing and repeating", () => {
	it("repeats all that a change typed as a change of its own", async () => {
		for (const text of ["P", "l", "a", "n"]) await session.run("text.type", { text });
		await session.run("edit.repeat");
		expect(paragraphs(session)).toEqual(["PlanPlan"]);
		await session.run("text.type", { text: "\n" });
		await session.run("text.type", { text: "a" });
		await session.run("edit.repeat");
		expect(paragraphs(session)).toEqual(["PlanPlan", "aa"]);
		expect(session.state().undo).toHaveLength(5);
	});

	it("repeats a formatting the way it went, not the other way", async () => {
		await session.open([FOX]);
		await session.run("text.select", { start: 4, end: 9 });
		await session.run("text.bold");
		await session.run("edit.repeat");
		expect(session.state().pressed).toContain("Bold");
	});

	it("repeats a change that was undone and redone", async () => {
		await session.open([FOX]);
		await session.run("text.delete", { what: "word-after" });
		await session.run("edit.undo");
		await session.run("edit.repeat");
		expect(session.state().redo).toEqual([]);
		await session.run("edit.repeat");
		expect(paragraphs(session)).toEqual(["brown fox jumps over the lazy dog."]);
	});

	it("refuses a place that the Undo list does not have", async () => {
		await session.run("text.type", { text: "Plan" });
		for (const step of [0, -1, 2, 1e308]) {
			await expect(session.run("edit.undo-to", { step })).rejects.toThrow("There is no change");
		}
		await expect(session.run("edit.undo-to")).rejects.toThrow("step must be a whole number.");
		expect(paragraphs(session)).toEqual(["Plan"]);
	});

	it("repeats nothing while Viewing", async () => {
		await session.run("text.type", { text: "Plan" });
		await session.run("tracking.mode", { mode: "Viewing" });
		for (const command of ["edit.undo", "edit.redo", "edit.repeat", "edit.undo-to"]) {
			await session.run(command, { step: 1 });
			expect(session.state().disabled).toContain(command);
		}
		expect(paragraphs(session)).toEqual(["Plan"]);
	});
});

describe("problems", () => {
	it("rejects with what is wrong and changes nothing", async () => {
		await session.open([FOX]);
		const before = session.state();
		await expect(session.run("text.place", { paragraph: 7 })).rejects.toThrow(
			"There is no paragraph 7.",
		);
		await expect(session.run("text.select", { end: 900 })).rejects.toThrow("holds only");
		await expect(session.run("text.move", { to: "sideways" })).rejects.toThrow("to must be one of");
		await expect(session.run("object.select", { objects: ["Box"] })).rejects.toThrow(
			"There is no object named Box.",
		);
		expect({ ...session.state(), problem: null }).toEqual(before);
	});

	it("keeps the document when a file is none", async () => {
		await session.open([FOX]);
		await expect(
			session.open([{ name: "broken.docx", bytes: strToU8("No document") }]),
		).rejects.toThrow("broken.docx");
		expect(session.state().document.name).toBe("fox.docx");
		expect(session.state().problem).toContain("Press cannot open broken.docx.");
	});
});

describe("saving", () => {
	it("writes a file that opens as the same document", async () => {
		await session.open([REPORT]);
		await session.run("text.type", { text: "Our " });
		const saved = await session.save({ name: "final", format: "dotx" });
		expect(saved.name).toBe("final.dotx");
		const { body } = session.state();
		await session.open([saved]);
		expect(session.state().body).toEqual(body);
		expect(session.state().document).toMatchObject({ name: "final.dotx", unsaved: false });
	});

	it("refuses names that a file cannot have", async () => {
		await expect(session.save({ name: "a/b" })).rejects.toThrow("A file name cannot contain");
		await expect(session.save({ name: " " })).rejects.toThrow("Type a file name.");
		expect(session.state().document.name).toBe("Document1");
	});
});
