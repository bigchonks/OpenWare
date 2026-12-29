import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentDocument } from "../../model/document.ts";
import type { TemplateName } from "../../model/document-templates.ts";
import { findChild } from "../../model/xml.ts";
import { templatePage } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

/** Starts a document from a template and gives its paragraphs outside tables. */
async function startFrom(template: TemplateName) {
	await session.run("file.new-from-gallery", { template });
	const { body } = session.state();
	return body.flatMap((block) => {
		if (block.kind !== "paragraph") return [];
		return [{ ...block, text: block.runs.map(({ text }) => text).join("") }];
	});
}

beforeEach(async () => {
	session = await createSession();
});

test("Starts a letter where no template is named, with nothing to save or undo", async () => {
	await session.run("file.new-from-gallery");
	const { document, selection, undo } = session.state();
	expect(document.name).toBe("Document1");
	expect(document.unsaved).toBe(false);
	expect(undo).toEqual([]);
	expect(selection.page).toBe(1);
	expect(session.state().body).toHaveLength(9);
});

test("Gives a memo bold labels, a tab stop and a line under its subject", async () => {
	const [, to] = await startFrom("Memo");
	expect(to?.text).toBe("To:\t[Name]");
	expect(to?.runs[0]).toMatchObject({ text: "To:", bold: true });
	expect(to?.tabStops).toEqual([{ position: 72, alignment: "Left", leader: "None" }]);
	const lines = currentDocument().body.paragraphs.map(({ element }) =>
		findChild(element, "w:pPr/w:pBdr/w:bottom"),
	);
	expect(lines.map((line) => line?.attributes["w:sz"])).toEqual([
		...[undefined, undefined, undefined, undefined],
		...["4", undefined],
	]);
	expect(lines[4]?.attributes["w:themeColor"]).toBe("text1");
});

test("Numbers an agenda and gives the skills of a CV bullets", async () => {
	const agenda = await startFrom("Agenda");
	const numbers = agenda.map(({ list }) => list?.label).filter((label) => label !== undefined);
	expect(numbers).toEqual(["1.", "2.", "3.", "4."]);
	const skills = (await startFrom("CV")).slice(-3);
	expect(skills.map(({ text, list }) => [text, list?.label])).toEqual(
		Array(3).fill(["[Skill]", "•"]),
	);
});

test("Ends the minutes with an empty paragraph after a table of four rows", async () => {
	const paragraphs = await startFrom("Minutes");
	const [table, last] = session.state().body.slice(-2);
	expect(table?.kind === "table" && table.rows.map(({ cells }) => cells.length)).toEqual([
		3, 3, 3, 3,
	]);
	expect(last?.kind).toBe("paragraph");
	expect(paragraphs.at(-1)?.text).toBe("");
});

/** How long drawing a page may take on a busy machine, which reads its fonts first, in milliseconds. */
const DRAWING_TIME = 20_000;

test("Draws the first page of a template", { timeout: DRAWING_TIME }, async () => {
	const { width, height, marks } = await templatePage("Report");
	expect(width).toBeLessThan(height);
	expect(JSON.stringify(marks)).toContain("[Report");
});

test("Changes nothing for a template that there is none of or a call without a file", async () => {
	await expect(session.run("file.new-from-gallery", { template: "Poster" })).rejects.toThrow();
	await expect(session.run("file.new-from-template")).rejects.toThrow("files");
	expect(session.state().document.name).toBe("Document1");
	expect(session.state().body).toHaveLength(1);
});
