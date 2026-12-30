import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const FOOTER = { footer: "primary", section: 1 };
const HEADER = { header: "primary", section: 1 };

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

const insert = (position: string, design: string) =>
	session.run("insert.page-number", { position, design });
const type = (text: string) => session.run("text.type", { text });
const place = (paragraph: number, offset: number) =>
	session.run("text.place", { paragraph, offset });
const cursor = () => session.state().selection.cursor;
const footers = () => session.state().pages.map((page) => page.footer);
const headers = () => session.state().pages.map((page) => page.header);

function bodyText(): string[] {
	return session
		.state()
		.body.map((block) =>
			block.kind === "paragraph" ? block.runs.map(({ text }) => text).join("") : "",
		);
}

/** The document saved and opened again with a part's text changed. */
async function reopenWith(path: string, change: (xml: string) => string): Promise<void> {
	const { bytes } = await session.save({ name: "changed", format: "docx" });
	const files = unzipSync(bytes);
	const xml = strFromU8(files[path] ?? new Uint8Array());
	const changed = zipSync({ ...files, [path]: strToU8(change(xml)) });
	await session.open([{ name: "changed.docx", bytes: changed }]);
}

test("A page number in the text follows its page, which is no change of its own", async () => {
	await type("See page ");
	await session.run("field.page");
	await type(".");
	expect(bodyText()).toEqual(["See page 1."]);
	const steps = session.state().undo.length;
	await place(1, 0);
	await session.run("insert.page-break");
	expect(bodyText().at(-1)).toBe("See page 2.");
	expect(session.state().undo).toHaveLength(steps + 1);
	await session.run("edit.undo");
	expect(bodyText()).toEqual(["See page 1."]);
});

test("The cursor stays in its text as a page number before it gets longer", async () => {
	for (let page = 1; page < 9; page += 1) await session.run("insert.page-break");
	await session.run("field.page");
	await type(" end");
	const last = bodyText().length;
	expect(bodyText().at(-1)).toBe("9 end");
	const head = await session.run("text.select", { paragraph: last, start: 2, end: 5 });
	expect(head).toBeUndefined();
	await place(1, 0);
	await session.run("insert.page-break");
	expect(bodyText().at(-1)).toBe("10 end");
	await place(last + 1, 3);
	await session.run("edit.undo");
	expect(bodyText().at(-1)).toBe("9 end");
});

test("Page X of Y goes into the text over the selection and is one design", async () => {
	await type("Here now");
	await session.run("text.select", { paragraph: 1, start: 5, end: 8 });
	await insert("current", "Page X of Y");
	expect(bodyText()).toEqual(["Here Page 1 of 1"]);
	expect(cursor()?.offset).toBe(16);
	await session.run("insert.remove-page-numbers");
	expect(bodyText()).toEqual(["Here Page 1 of 1"]);
	await session.run("edit.undo");
	expect(bodyText()).toEqual(["Here now"]);
});

test("DATE and TIME fields read the clock when a document opens, but for locked ones", async () => {
	await session.run("field.date");
	const [today] = bodyText();
	const old = (xml: string) => xml.replace(`>${today}<`, ">01/02/2003<");
	await reopenWith("word/document.xml", old);
	expect(bodyText()).toEqual([today]);
	expect(session.state().document.unsaved).toBe(false);
	const locked = (xml: string) =>
		old(xml).replace('w:fldCharType="begin"', 'w:fldCharType="begin" w:fldLock="1"');
	await reopenWith("word/document.xml", locked);
	expect(bodyText()).toEqual(["01/02/2003"]);
});

test("A design keeps the cursor in the text that it goes above", async () => {
	await session.run("header.edit-footer");
	await type("Ours");
	await insert("bottom", "Accent Tile");
	expect(footers()).toEqual([" 1 \nOurs"]);
	expect(cursor()).toEqual({ in: FOOTER, paragraph: 2, offset: 4 });
	await session.run("insert.remove-page-numbers");
	expect(footers()).toEqual(["Ours"]);
	expect(cursor()).toEqual({ in: FOOTER, paragraph: 1, offset: 4 });
});

test("Designs replace each other, and removing the last leaves an empty paragraph", async () => {
	await insert("margins", "Side Left");
	const [box] = session.state().objects;
	expect(box).toMatchObject({ name: "Text Box 1", kind: "text-box", left: 16, width: 40 });
	expect(box?.fill.kind).toBe("none");
	expect(box?.line.kind).toBe("none");
	await insert("top", "Accent Line");
	expect(session.state().objects).toEqual([]);
	expect(headers()).toEqual(["1"]);
	await session.run("insert.remove-page-numbers");
	const text = session.state().texts.find(({ in: where }) => where !== null && "header" in where);
	expect(text?.blocks).toMatchObject([{ kind: "paragraph", style: "Header", runs: [] }]);
});

test("Removing a selected box puts the cursor in the header it was in", async () => {
	await insert("margins", "Side Right");
	await session.run("text.place", { in: { object: "Text Box 1" } });
	await session.run("insert.remove-page-numbers");
	expect(session.state().objects).toEqual([]);
	expect(cursor()).toEqual({ in: HEADER, paragraph: 1, offset: 0 });
});

test("Removing takes page numbers out of the text of a header and leaves the rest", async () => {
	await session.run("header.edit");
	await type("No. ");
	await session.run("field.page");
	await type(" here");
	expect(headers()).toEqual(["No. 1 here"]);
	await session.run("insert.remove-page-numbers");
	expect(headers()).toEqual(["No.  here"]);
	const steps = session.state().undo.length;
	await session.run("insert.remove-page-numbers");
	expect(session.state().undo).toHaveLength(steps);
});

test("A watermark stays as page numbers come and go", async () => {
	await session.run("header.edit");
	await type("x");
	const mark =
		'<w:r><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml" id="WaterMark1" style="position:absolute"/></w:pict></w:r>';
	const files = unzipSync((await session.save({ name: "changed", format: "docx" })).bytes);
	const header = Object.keys(files).find((path) => /^word\/header\d+\.xml$/.test(path)) ?? "";
	await reopenWith(header, (xml) => xml.replace(/<w:r>.*<\/w:r>/, mark));
	const saved = async () => {
		const { bytes } = await session.save();
		return strFromU8(unzipSync(bytes)[header] ?? new Uint8Array());
	};
	await insert("top", "Number Right");
	expect(headers()).toEqual(["1"]);
	expect(await saved()).toContain("WaterMark1");
	await session.run("insert.remove-page-numbers");
	expect(headers()).toEqual([""]);
	expect(await saved()).toContain("WaterMark1");
});

test("A design that a place does not have is a problem and changes nothing", async () => {
	await expect(insert("margins", "Number Left")).rejects.toThrow(
		"There is no page number named Number Left.",
	);
	await expect(insert("top", "toString")).rejects.toThrow(
		"There is no page number named toString.",
	);
	await expect(insert("middle", "Number Left")).rejects.toThrow();
	expect(session.state().undo).toEqual([]);
});

test("No field and no page number is inserted while viewing", async () => {
	await session.run("tracking.mode", { mode: "Viewing" });
	const commands = ["insert.page-number", "insert.remove-page-numbers"];
	const fields = ["field.page", "field.date", "field.time"];
	expect(session.state().disabled).toEqual(expect.arrayContaining([...commands, ...fields]));
	await insert("bottom", "Number Left");
	expect(footers()).toEqual([""]);
});
