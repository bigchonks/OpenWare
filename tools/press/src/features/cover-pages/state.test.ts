import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { COVER_DESIGNS } from "../../model/cover-designs.ts";

const COVER = "insert.cover-page";
const REMOVE = "insert.remove-cover-page";
const BLANK = "insert.blank-page";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
});

const place = (paragraph: number, offset = 0) => session.run("text.place", { paragraph, offset });
const type = (text: string) => session.run("text.type", { text });
const cover = (design: string) => session.run(COVER, { design });

/** The texts of the body's paragraphs without their page breaks. */
const texts = () =>
	session
		.state()
		.body.flatMap((block) =>
			block.kind === "paragraph" ? [block.runs.map(({ text }) => text).join("")] : [],
		)
		.map((text) => text.replaceAll("\f", ""));

/** Types over all of a paragraph, letter by letter as a person does. */
async function typeOver(paragraph: number, text: string): Promise<void> {
	const end = texts()[paragraph - 1]?.length ?? 0;
	await session.run("text.select", { paragraph, start: 0, end });
	for (const letter of text) await type(letter);
}

test("Every design takes one page and puts the text after it", async () => {
	await type("Body");
	for (const [name] of COVER_DESIGNS) {
		await cover(name);
		expect(session.state().pages).toHaveLength(2);
		expect(texts().slice(-2)).toEqual(["", "Body"]);
		expect([...texts().slice(0, 4)].sort()).toEqual(
			["Guest", "[Date]", "[Document subtitle]", "[Document title]"].sort(),
		);
	}
});

test("Every design fits on a page that lies", async () => {
	await session.run("layout.orientation", { orientation: "landscape" });
	for (const [name] of COVER_DESIGNS) {
		await cover(name);
		expect(session.state().pages, name).toHaveLength(2);
	}
});

test("A design in place of another keeps what was typed, in the order of its own", async () => {
	await cover("Ruled");
	await typeOver(1, "May");
	await typeOver(2, "Plan");
	await typeOver(4, "Ana");
	await cover("Headline");
	expect(texts()).toEqual(["Plan", "[Document subtitle]", "Ana", "May", "", ""]);
	await cover("Ruled");
	expect(texts()).toEqual(["May", "Plan", "[Document subtitle]", "Ana", "", ""]);
});

test("Text typed beside the fields stays on the cover page of another design", async () => {
	await cover("Margin Bar");
	await place(4, 6);
	await type("\nDraft");
	await cover("Centred");
	expect(texts()).toEqual([
		...["[Document title]", "[Document subtitle]", "Guest", "[Date]", "Draft", "", ""],
	]);
	expect(session.state().pages).toHaveLength(2);
});

test("The cursor stays in its text, and goes to the start with the cover page it was on", async () => {
	await type("Body");
	await cover("Frame");
	const { cursor } = session.state().selection;
	expect(cursor).toMatchObject({ paragraph: 6, offset: 4 });
	await session.run("object.select", { objects: ["Rectangle 1"] });
	await session.run(REMOVE);
	expect(texts()).toEqual(["Body"]);
	expect(session.state().selection.cursor).toMatchObject({ paragraph: 1, offset: 0 });
});

test("A cover page is one step of Undo, and a name that is none changes nothing", async () => {
	await cover("Split");
	await session.run("edit.undo");
	expect(session.state().pages).toHaveLength(1);
	expect(session.state().objects).toEqual([]);
	await expect(cover("toString")).rejects.toThrow("There is no cover page named toString.");
	expect(session.state().pages).toHaveLength(1);
});

test("A first page with a header of its own keeps it once the cover page goes", async () => {
	await session.run("header.different-first-page", { on: true });
	await session.run("header.edit");
	await type("Own");
	await session.run("header.close");
	await cover("Corner");
	await session.run(REMOVE);
	expect(session.state().pages[0]?.header).toBe("Own");
});

test("A cover page goes in and out while its first page's header is edited", async () => {
	await session.run("header.edit");
	await cover("Margin Bar");
	expect(session.state().selection.cursor?.in).toMatchObject({ header: "first" });
	await session.run(REMOVE);
	expect(session.state().selection.cursor?.in).toMatchObject({ header: "primary" });
});

test("A blank page in a table goes above the row of the cursor", async () => {
	await session.run("table.insert", { rows: 2, columns: 2 });
	await session.run("text.place", {
		in: { table: 1, row: 2, column: 1 },
		paragraph: 1,
		offset: 0,
	});
	await session.run(BLANK);
	const { body, pages, selection } = session.state();
	expect(body.map(({ kind }) => kind)).toEqual([
		...["table", "paragraph", "paragraph", "table", "paragraph"],
	]);
	expect(pages).toHaveLength(3);
	expect(selection).toMatchObject({ page: 2, cursor: { in: null, paragraph: 2, offset: 0 } });
});
