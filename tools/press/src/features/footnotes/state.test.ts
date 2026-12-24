import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import type { LaidPage } from "../../model/layout.ts";
import { currentLayout } from "../../model/state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

const lines = (count: number, text = "Line") =>
	Array.from({ length: count }, (_, index) => `${text} ${index + 1}`).join("\n");

const place = (paragraph: number, offset = 0) => session.run("text.place", { paragraph, offset });

const cursor = () => session.state().selection.cursor;

/** Adds a note at the start of a paragraph and types its text. */
async function addNote(kind: "footnote" | "endnote", paragraph: number, text: string) {
	await place(paragraph);
	await session.run(`note.insert-${kind}`);
	await session.run("text.type", { text });
}

/** The lowest edge of the text of a page, or 0 for a page without any. */
function textEnd({ body }: LaidPage): number {
	return Math.max(0, ...body.lines.map(({ top, box }) => top + box.height));
}

/** Expects the footnotes of every page to stand below its text and above its footer. */
function expectNotesBelowText(): void {
	for (const page of currentLayout().pages) {
		for (const { top, height } of page.notes) {
			expect(top).toBeGreaterThanOrEqual(textEnd(page));
			expect(top + height).toBeLessThanOrEqual(page.bottom + 0.1);
		}
	}
}

async function savedPart(path: string): Promise<string> {
	const { bytes } = await session.save({ format: "docx" });
	const part = unzipSync(bytes)[path];
	return part === undefined ? "" : strFromU8(part);
}

describe("laying out notes", () => {
	it("keeps footnotes at the foot of the page that their marks are on", async () => {
		await session.run("text.type", { text: lines(60) });
		await addNote("footnote", 3, "Near the top");
		await addNote("footnote", 20, "Further down");
		await addNote("footnote", 50, "On another page");
		expect(session.state().footnotes.map(({ page }) => page)).toEqual([1, 1, 2]);
		expectNotesBelowText();
		const [first] = currentLayout().pages;
		const last = first?.notes.at(-1);
		expect((last?.top ?? 0) + (last?.height ?? 0)).toBeCloseTo(first?.bottom ?? 0, 0);
	});

	it("moves a line to the next page with a footnote that has no room beside it", async () => {
		await session.run("text.type", { text: lines(25) });
		const before = currentLayout().pages.length;
		await addNote("footnote", 25, lines(8, "Note"));
		expect(before).toBe(1);
		expect(session.state().footnotes[0]?.page).toBe(session.state().pages.length);
		expectNotesBelowText();
	});

	it("goes on with a long footnote at the foot of the pages after", async () => {
		await session.run("text.type", { text: lines(3) });
		await addNote("footnote", 2, lines(150, "Note"));
		const { pages } = currentLayout();
		expect(pages.length).toBeGreaterThan(2);
		const texts = pages.flatMap(({ notes }) => notes.flatMap((note) => note.lines));
		expect(texts).toHaveLength(150);
		expectNotesBelowText();
		const widths = pages.map(({ rules }) => rules[0]?.width ?? 0);
		expect(widths[0]).toBe(144);
		expect(widths[1]).toBeGreaterThan(400);
	});

	it("puts endnotes after the last paragraph, on as many pages as they take", async () => {
		await session.run("text.type", { text: lines(5) });
		await addNote("endnote", 4, lines(100, "Later"));
		await addNote("endnote", 2, "Sooner");
		const { endnotes, pages } = session.state();
		expect(endnotes.map(({ mark, page }) => [mark, page])).toEqual([
			["i", 1],
			["ii", 1],
		]);
		expect(pages.length).toBeGreaterThan(1);
		expect(pages[0]?.text).not.toContain("Sooner");
		expectNotesBelowText();
	});

	it("keeps the footnotes of sections that share a page apart", async () => {
		await session.run("text.type", { text: lines(6) });
		await place(4);
		await session.run("layout.section-break", { kind: "continuous" });
		await addNote("footnote", 1, "Of the first section");
		await addNote("footnote", 6, "Of the second section");
		const [page, ...others] = currentLayout().pages;
		expect(others).toEqual([]);
		const [first, second] = page?.notes ?? [];
		expect(first?.note.number).toBe(1);
		expect((first?.top ?? 0) + (first?.height ?? 0)).toBeLessThan(second?.top ?? 0);
		expectNotesBelowText();
	});
});

describe("editing notes", () => {
	it("is one change that Undo takes back", async () => {
		await session.run("text.type", { text: "Text" });
		await session.run("note.insert-footnote");
		expect(session.state().undo[0]).toBe("Insert Footnote");
		expect(cursor()).toEqual({ in: { footnote: 1 }, paragraph: 1, offset: 2 });
		await session.run("edit.undo");
		expect(session.state().footnotes).toEqual([]);
		expect(cursor()).toEqual({ in: null, paragraph: 1, offset: 4 });
	});

	it("leaves a note whose mark was deleted out of the saved file", async () => {
		await session.run("text.type", { text: "One\nTwo" });
		await addNote("footnote", 1, "Kept");
		await addNote("footnote", 2, "Lost");
		await place(2, 1);
		await session.run("text.delete", { what: "character-before" });
		const saved = await savedPart("word/footnotes.xml");
		expect(saved).toContain("Kept");
		expect(saved).not.toContain("Lost");
		await session.run("edit.undo");
		expect(session.state().footnotes.map(({ text }) => text)).toEqual(["Kept", "Lost"]);
	});

	it("names the lines above notes in the settings", async () => {
		await session.run("note.insert-endnote");
		const settings = await savedPart("word/settings.xml");
		expect(settings).toContain('<w:endnotePr><w:endnote w:id="-1"/><w:endnote w:id="0"/>');
	});

	it("takes notes in cells and goes through them in the order of the text", async () => {
		await session.run("table.insert", { columns: 2, rows: 1 });
		await session.run("text.place", { in: { table: 1, row: 1, column: 2 }, paragraph: 1 });
		await session.run("note.insert-footnote");
		await session.run("text.type", { text: "In a cell" });
		expect(session.state().footnotes).toMatchObject([
			{ text: "In a cell", at: { in: { table: 1, row: 1, column: 2 }, offset: 0 } },
		]);
		await session.run("note.show");
		expect(cursor()?.in).toEqual({ table: 1, row: 1, column: 2 });
		expectNotesBelowText();
	});
});

describe("going to notes", () => {
	it("goes back to the footnote before the cursor, and from a note to those beside it", async () => {
		await session.run("text.type", { text: lines(4) });
		await addNote("footnote", 2, "One");
		await addNote("footnote", 4, "Two");
		await session.run("note.previous-footnote");
		expect(cursor()).toMatchObject({ in: null, paragraph: 2, offset: 0 });
		await session.run("note.previous-footnote");
		expect(cursor()).toMatchObject({ in: null, paragraph: 2, offset: 0 });
	});

	it("goes to the last note where none is after the cursor", async () => {
		await session.run("text.type", { text: lines(4) });
		await addNote("footnote", 2, "One");
		await place(4);
		await session.run("note.show");
		expect(cursor()?.in).toEqual({ footnote: 1 });
	});

	it("tells of an area that it does not know or that has no notes", async () => {
		expect(session.state().disabled).toContain("note.show");
		await session.run("note.insert-footnote");
		await place(1);
		await expect(session.run("note.show", { area: "margins" })).rejects.toThrow("area must be");
		await expect(session.run("note.show", { area: "endnotes" })).rejects.toThrow("no endnotes");
	});

	it("is not offered in a header", async () => {
		await session.run("header.edit");
		const { disabled } = session.state();
		expect(disabled).toContain("note.insert-footnote");
		expect(disabled).toContain("note.insert-endnote");
	});
});
