import { PDFDocument } from "pdf-lib";
import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { chosenSheets, layOutChosen } from "../../model/chosen-pages.ts";
import { pageSettings } from "../../model/pdf-settings.ts";
import type { Mark } from "../../model/sketch.ts";
import { sketchSheet } from "../../model/sketch-sheet.ts";

interface Printed {
	readonly name: string;
	readonly bytes: Uint8Array;
	readonly pages: number;
}

/** A new document with a page for each text. */
async function sessionWith(...pages: readonly string[]) {
	const session = await createSession();
	for (const [at, text] of pages.entries()) {
		if (at > 0) await session.run("insert.page-break");
		await session.run("text.type", { text });
	}
	return session;
}

/** All the text of some marks, without the spaces, which are not drawn. */
function textOf(marks: readonly Mark[]): string {
	return marks
		.map((mark) => {
			if (mark.kind === "text") return mark.text;
			return "marks" in mark ? textOf(mark.marks) : "";
		})
		.join("");
}

/** The sheets that the preview shows for some settings. */
async function preview(args = {}) {
	const settings = pageSettings(args);
	const chosen = await layOutChosen(settings);
	return chosenSheets(chosen, settings).map((places) => sketchSheet(chosen, places, settings));
}

test("Printing resolves with a PDF of the document's name and its number of sheets", async () => {
	const session = await sessionWith("One", "Two", "Three");
	const { name, bytes, pages } = (await session.run("file.print", { perSheet: 2 })) as Printed;
	expect(name).toBe("Document1.pdf");
	expect(pages).toBe(2);
	expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
	expect(session.state().document).toMatchObject({ name: "Document1", unsaved: true });
});

test("Printing takes bad input as a problem and changes nothing", async () => {
	const session = await sessionWith("One");
	const { body, undo } = session.state();
	const bad = [
		{ range: "some" },
		{ range: "pages" },
		{ range: "pages", pages: "1-999999999999" },
		{ range: "selection" },
		{ perSheet: 1e12 },
		{ paper: null },
		{ markup: "yes" },
	];
	for (const args of bad) {
		await expect(session.run("file.print", args)).rejects.toThrow();
		expect(session.state().problem).not.toBeNull();
	}
	expect(session.state().body).toEqual(body);
	expect(session.state().undo).toEqual(undo);
});

test("The preview shows the sheets that the settings print", async () => {
	await sessionWith("One", "Two", "Three");
	expect((await preview()).map(({ marks }) => textOf(marks))).toEqual(["One", "Two", "Three"]);
	expect((await preview({ parity: "odd" })).map(({ marks }) => textOf(marks))).toEqual([
		"One",
		"Three",
	]);
	const [first, second] = await preview({ perSheet: 2, paper: "A5" });
	expect(textOf(first?.marks ?? [])).toBe("OneTwo");
	expect(textOf(second?.marks ?? [])).toBe("Three");
	expect(first?.width).toBeCloseTo(595.3, 0);
	expect(first?.height).toBeCloseTo(419.5, 0);
});

test("The preview shows comments and deleted text while markup prints", async () => {
	const session = await sessionWith("Keep gone");
	await session.run("comment.new");
	await session.run("comment.post", { text: "Remark" });
	await session.run("text.place", { paragraph: 1, offset: 9 });
	await session.run("tracking.track-changes");
	for (let count = 0; count < 4; count += 1)
		await session.run("text.delete", { what: "character-before" });
	const all = async (args: object) => {
		const sheets = await preview(args);
		return sheets.map(({ marks }) => textOf(marks)).join("");
	};
	const [shown, left] = [await all({}), await all({ markup: false })];
	expect(shown).toContain("Keepgone");
	expect(shown).toContain("Remark");
	expect(left).toBe("Keep");
});
