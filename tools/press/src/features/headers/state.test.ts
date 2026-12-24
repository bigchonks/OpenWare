import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml";
const PARTS = "application/vnd.openxmlformats-package";
const HEADER = { header: "primary", section: 1 };
const WATERMARK =
	'<w:r><w:pict><v:shape id="PowerPlusWaterMarkObject1" style="position:absolute"/></w:pict></w:r>';

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

function paragraph(text: string): string {
	return `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
}

/** Opens a document whose one section has a header with a watermark, and with the title given. */
function openHeaded({ title = "", section = "" }): Promise<void> {
	const names = `xmlns:w="${WORD}" xmlns:r="${OFFICE}" xmlns:v="urn:schemas-microsoft-com:vml"`;
	const relation = (id: number, type: string, target: string) =>
		`<Relationship Id="rId${id}" Type="${type}" Target="${target}"/>`;
	const relations = (inside: string) =>
		`<Relationships xmlns="${PACKAGE}/relationships">${inside}</Relationships>`;
	const own = `<w:headerReference w:type="default" r:id="rId1"/>${section}`;
	const core = `${PACKAGE}/relationships/metadata/core-properties`;
	const override = (path: string, type: string) =>
		`<Override PartName="${path}" ContentType="${type}"/>`;
	const types = [
		`<Default Extension="rels" ContentType="${PARTS}.relationships+xml"/>`,
		override("/word/document.xml", `${TYPE}.document.main+xml`),
		override("/word/header1.xml", `${TYPE}.header+xml`),
		override("/docProps/core.xml", `${PARTS}.core-properties+xml`),
	];
	const parts = {
		"[Content_Types].xml": `<Types xmlns="${PACKAGE}/content-types">${types.join("")}</Types>`,
		"_rels/.rels": relations(
			relation(1, `${OFFICE}/officeDocument`, "word/document.xml") +
				relation(2, core, "docProps/core.xml"),
		),
		"docProps/core.xml": `<cp:coreProperties xmlns:cp="${PACKAGE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title></cp:coreProperties>`,
		"word/_rels/document.xml.rels": relations(relation(1, `${OFFICE}/header`, "header1.xml")),
		"word/header1.xml": `<w:hdr ${names}><w:p>${WATERMARK}<w:r><w:t>Draft</w:t></w:r></w:p>${paragraph("Second")}</w:hdr>`,
		"word/document.xml": `<w:document ${names}><w:body>${paragraph("Body")}<w:sectPr>${own}</w:sectPr></w:body></w:document>`,
	};
	const entries = Object.entries(parts).map(([path, xml]) => [path, strToU8(xml)] as const);
	return session.open([{ name: "headed.docx", bytes: zipSync(Object.fromEntries(entries)) }]);
}

const cursor = () => session.state().selection.cursor;
const headers = () => session.state().pages.map((page) => page.header);

test("A page or design that does not exist is a problem and changes nothing", async () => {
	const before = session.state();
	const wrong: [string, Record<string, unknown>, string][] = [
		["header.edit", { page: 0 }, "There is no page 0."],
		["header.edit", { page: 1e300 }, `There is no page ${1e300}.`],
		["header.edit-footer", { page: "one" }, "page must be a whole number."],
		["header.edit-footer", { page: Number.NaN }, "page must be a whole number."],
		["header.insert", { design: "Plain" }, "There is no header named Plain."],
		["header.insert", { design: "toString" }, "There is no header named toString."],
		["header.insert-footer", { design: "Plain" }, "There is no footer named Plain."],
		["header.insert", {}, "design must be text."],
		["header.insert", { design: 3 }, "design must be text."],
	];
	for (const [command, args, message] of wrong) {
		await expect(session.run(command, args), message).rejects.toThrow(message);
		expect(session.state()).toEqual({ ...before, problem: message });
	}
});

test("Looking at an empty header changes nothing", async () => {
	await session.run("header.edit");
	expect(cursor()).toEqual({ in: HEADER, paragraph: 1, offset: 0 });
	await session.run("header.close");
	expect(session.state().undo).toEqual([]);
	expect(session.state().document.unsaved).toBe(false);
});

test("Undo takes a design back with the header it made, and Redo brings it again", async () => {
	await session.run("header.insert", { design: "Rule" });
	expect(session.state().undo).toEqual(["Header"]);
	await session.run("edit.undo");
	expect(headers()).toEqual([""]);
	expect(cursor()?.in).toBeNull();
	await session.run("edit.redo");
	expect(headers()).toEqual(["[Document title]\t1"]);
});

test("A design shows the document's title and selects no text where nothing is to fill in", async () => {
	await openHeaded({ title: "Plans" });
	await session.run("header.insert", { design: "Rule" });
	expect(headers()).toEqual(["Plans\t1"]);
	expect(session.state().selection.text).toBe("");
	await session.run("header.insert", { design: "Dateline" });
	expect(headers()).toEqual(["[Date]\tPlans"]);
	expect(session.state().selection.text).toBe("[Date]");
});

test("A watermark stays when a design takes the header's place and when that is removed", async () => {
	await openHeaded({});
	const saved = async () => {
		const files = await session.save();
		return strFromU8(unzipSync(files.bytes)["word/header1.xml"] ?? new Uint8Array());
	};
	await session.run("header.insert", { design: "Blank" });
	expect(await saved()).toContain("PowerPlusWaterMarkObject1");
	await session.run("header.remove");
	expect(await saved()).toContain("PowerPlusWaterMarkObject1");
	expect(headers()).toEqual([""]);
	expect(cursor()).toEqual({ in: HEADER, paragraph: 1, offset: 0 });
});

test("Removing a header from the body leaves the cursor there", async () => {
	await openHeaded({});
	await session.run("text.place", { paragraph: 1, offset: 2 });
	await session.run("header.remove");
	expect(headers()).toEqual([""]);
	expect(cursor()).toEqual({ in: null, paragraph: 1, offset: 2 });
	await session.run("header.remove-footer");
	expect(session.state().undo).toEqual(["Remove Header"]);
});

test("The first page's header comes before the primary one", async () => {
	await openHeaded({ section: "<w:titlePg/>" });
	await session.run("insert.page-break");
	await session.run("header.edit", { page: 1 });
	expect(cursor()?.in).toEqual({ header: "first", section: 1 });
	expect(session.state().disabled).toContain("header.previous");
	await session.run("header.next");
	expect(cursor()?.in).toEqual(HEADER);
	expect(session.state().selection.page).toBe(2);
	expect(session.state().disabled).toContain("header.next");
});

test("Viewing goes to headers but changes none", async () => {
	await session.run("tracking.mode", { mode: "Viewing" });
	await session.run("header.insert", { design: "Blank" });
	await session.run("header.remove");
	expect(headers()).toEqual([""]);
	await session.run("header.edit");
	expect(cursor()?.in).toEqual(HEADER);
	expect(session.state().menus).toContain("Header & Footer");
});

test("Each design stands on one line, whatever words follow its tabs", async () => {
	for (const design of ["Byline", "Corner Number", "Dateline", "Centre Title"]) {
		await session.run("header.insert-footer", { design });
		expect(currentLayout().pages[0]?.footer.lines, design).toHaveLength(1);
	}
});
