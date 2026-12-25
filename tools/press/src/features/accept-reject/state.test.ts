import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const MAIN = "word/document.xml";
const BY_SAM = 'w:id="901" w:author="Sam" w:date="2026-01-05T09:00:00Z"';
const BY_ANA = 'w:id="902" w:author="Ana" w:date="2026-01-05T09:00:00Z"';

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

const texts = () =>
	session
		.state()
		.body.map((block) =>
			block.kind === "paragraph" ? block.runs.map((run) => run.text).join("") : "table",
		);
const changes = () => session.state().changes.map(({ kind, text }) => [kind, text]);
const place = (paragraph: number, offset: number) =>
	session.run("text.place", { paragraph, offset });
const selected = () => session.state().selection.ranges[0];

async function savedParts(): Promise<Record<string, Uint8Array>> {
	const { bytes } = await session.save({ name: "Saved", format: "docx" });
	return unzipSync(bytes);
}

async function savedXml(): Promise<string> {
	return strFromU8((await savedParts())[MAIN] ?? new Uint8Array());
}

/** Opens a document whose body holds `xml`. */
async function openBody(xml: string): Promise<void> {
	const parts = await savedParts();
	const before = strFromU8(parts[MAIN] ?? new Uint8Array());
	const after = before.replace(/<w:body>.*<w:sectPr/s, () => `<w:body>${xml}<w:sectPr`);
	const bytes = zipSync({ ...parts, [MAIN]: strToU8(after) });
	await session.open([{ name: "Made.docx", bytes }]);
}

const run = (text: string, properties = "") =>
	`<w:r>${properties}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const deletedRun = (text: string) =>
	`<w:r><w:delText xml:space="preserve">${text}</w:delText></w:r>`;
const inserted = (content: string, by = BY_SAM) => `<w:ins ${by}>${content}</w:ins>`;
const deleted = (text: string, by = BY_SAM) => `<w:del ${by}>${deletedRun(text)}</w:del>`;
const paragraph = (content: string, properties = "") =>
	`<w:p><w:pPr>${properties}</w:pPr>${content}</w:p>`;
const markDeleted = `<w:rPr><w:del ${BY_SAM}/></w:rPr>`;
const markInserted = `<w:rPr><w:ins ${BY_SAM}/></w:rPr>`;

test("accepts a deleted mark by joining the paragraphs, and rejects it by keeping both", async () => {
	await openBody(paragraph(run("One"), markDeleted) + paragraph(run("Two")));
	await session.run("tracking.accept-all");
	expect(texts()).toEqual(["OneTwo"]);
	await session.run("edit.undo");
	await session.run("tracking.reject-all");
	expect(texts()).toEqual(["One", "Two"]);
	expect(changes()).toEqual([]);
});

test("joins several paragraphs whose marks go, and rejects the paragraphs typed between two others", async () => {
	await session.run("text.type", { text: "One\nFour" });
	await session.run("tracking.track-changes", { on: true });
	await place(1, 3);
	await session.run("text.type", { text: "\nTwo\nThree" });
	expect(texts()).toEqual(["One", "Two", "Three", "Four"]);
	await session.run("tracking.reject-all");
	expect(texts()).toEqual(["One", "Four"]);
	expect(session.state().undo[0]).toBe("Reject All Changes");
	await session.run("edit.undo");
	await session.run("tracking.accept-all");
	expect(texts()).toEqual(["One", "Two", "Three", "Four"]);
	expect(await savedXml()).not.toContain("w:ins");
});

test("takes a deleted paragraph before a table away, and keeps the last one of a cell", async () => {
	const cell = `<w:tc>${paragraph(deleted("Cell"), markDeleted)}</w:tc>`;
	const table = `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2000"/></w:tblGrid><w:tr>${cell}</w:tr></w:tbl>`;
	const body = paragraph(deleted("Gone"), markDeleted) + table + paragraph(run("End"));
	await openBody(paragraph(run("Start")) + body);
	await place(3, 2);
	await session.run("tracking.accept-all");
	expect(texts()).toEqual(["Start", "table", "End"]);
	expect(changes()).toEqual([]);
	expect(session.state().selection.cursor).toMatchObject({ paragraph: 2, offset: 2 });
});

test("rejects an insertion with the deletion inside it, and accepts each of the two alone", async () => {
	const nested = inserted(run("new ") + deleted("old ", BY_ANA));
	await openBody(paragraph(run("A ") + nested + run("end")));
	expect(changes()).toEqual([
		["Inserted", "new old "],
		["Deleted", "old "],
	]);
	await session.run("tracking.reject", { change: 1 });
	expect(texts()).toEqual(["A end"]);
	await session.run("edit.undo");
	await session.run("tracking.accept", { change: 1 });
	expect(changes()).toEqual([["Deleted", "old "]]);
	await session.run("tracking.reject", { change: 1 });
	expect(texts()).toEqual(["A new old end"]);
	expect(await savedXml()).not.toContain("w:delText");
});

test("settles formatting of text, of its mark and of a paragraph", async () => {
	const change = `<w:rPrChange ${BY_ANA}><w:rPr><w:i/></w:rPr></w:rPrChange>`;
	const bold = `<w:rPr><w:b/>${change}</w:rPr>`;
	const centred = `<w:jc w:val="center"/>${bold}<w:pPrChange ${BY_SAM}><w:pPr/></w:pPrChange>`;
	await openBody(paragraph(run("Text", bold), centred) + paragraph(run("End")));
	const described = session.state().changes.map(({ text, description }) => [text, description]);
	expect(described).toEqual([
		["Text\n", "Centred"],
		["Text\n", "Font: Bold, Not Italic"],
	]);
	const look = () => {
		const [first] = session.state().body;
		if (first?.kind !== "paragraph") throw new Error("There is no paragraph");
		const { bold: isBold, italic } = first.runs[0] ?? {};
		return [first.align, isBold, italic, first.mark.bold];
	};
	await session.run("tracking.reject", { change: 1 });
	expect(look()).toEqual(["left", true, false, true]);
	await session.run("tracking.reject-all");
	expect(look()).toEqual(["left", false, true, false]);
	await session.run("edit.undo");
	await session.run("edit.undo");
	await session.run("tracking.accept-all");
	expect(look()).toEqual(["centre", true, false, true]);
	expect(await savedXml()).not.toContain("PrChange");
});

test("goes round the changes in both directions, and selects one by its number", async () => {
	const second = paragraph(deleted("two") + run(" end"));
	await openBody(paragraph(run("a ") + inserted(run("one"))) + second);
	await session.run("tracking.next");
	expect(selected()).toMatchObject({ paragraph: 1, start: 2, end: 5 });
	await session.run("tracking.next");
	expect(selected()).toMatchObject({ paragraph: 2, start: 0, end: 3 });
	await session.run("tracking.next");
	expect(selected()).toMatchObject({ paragraph: 1, start: 2 });
	await session.run("tracking.previous");
	expect(selected()).toMatchObject({ paragraph: 2, start: 0 });
	await session.run("tracking.select", { change: 1 });
	expect(selected()).toMatchObject({ paragraph: 1, start: 2 });
	const missing = session.run("tracking.select", { change: 3 });
	await expect(missing).rejects.toThrow("There is no tracked change 3.");
});

test("goes past the mark of a paragraph before a table", async () => {
	const table = `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:tc>${paragraph("")}</w:tc></w:tr></w:tbl>`;
	const end = paragraph(run("x") + inserted(run("end")));
	await openBody(paragraph(run("One"), markInserted) + table + end);
	await session.run("tracking.next");
	expect(selected()).toMatchObject({ paragraph: 1, start: 3, end: 3 });
	await session.run("tracking.next");
	expect(selected()).toMatchObject({ paragraph: 2, start: 1, end: 4 });
});

test("leaves the cursor right where repeated words are deleted", async () => {
	await openBody(paragraph(run("over ") + deleted("the ") + run("the dog")));
	await session.run("text.select", { paragraph: 1, start: 5, to: 1, end: 9 });
	await session.run("tracking.accept");
	expect(texts()).toEqual(["over the dog"]);
	expect(selected()).toMatchObject({ start: 5, end: 5 });
});

test("rejects part of an inserted field without breaking the field", async () => {
	const mark = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
	const code = "<w:r><w:instrText>QUOTE</w:instrText></w:r>";
	const field = mark("begin") + code + mark("separate") + run("result") + mark("end");
	await openBody(paragraph(run("a ") + inserted(field)));
	await session.run("text.select", { paragraph: 1, start: 2, to: 1, end: 5 });
	await session.run("tracking.reject");
	expect(texts()).toEqual(["a ult"]);
	const xml = await savedXml();
	expect(xml.match(/w:fldCharType="(begin|end)"/g)).toHaveLength(2);
});

test("settles changes in headers with those of the body as one step", async () => {
	await session.run("text.type", { text: "Body" });
	await session.run("tracking.track-changes", { on: true });
	await session.run("text.type", { text: " more" });
	const header = { header: "primary", section: 1 };
	await session.run("text.place", { in: header, paragraph: 1, offset: 0 });
	await session.run("text.type", { text: "Top" });
	expect(changes()).toHaveLength(2);
	await session.run("tracking.accept-all", { stop: true });
	expect(changes()).toEqual([]);
	expect(session.state().mode).toBe("Editing");
	await session.run("edit.undo");
	expect(changes()).toHaveLength(2);
});

test("is disabled while Viewing, and finds nothing where nothing is tracked", async () => {
	const none = "There are no tracked changes in the document.";
	for (const command of ["accept-all", "reject-shown", "accept-next", "previous"]) {
		await expect(session.run(`tracking.${command}`)).rejects.toThrow(none);
	}
	await session.run("tracking.accept-all", { stop: true });
	expect(session.state().undo).toEqual([]);
	await session.run("tracking.mode", { mode: "Viewing" });
	const { disabled } = session.state();
	expect(disabled).toEqual(expect.arrayContaining(["tracking.accept", "tracking.reject-all"]));
	expect(disabled).not.toContain("tracking.next");
});
