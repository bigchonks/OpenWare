import { expect, test } from "vitest";
import { emptyToolkit, fixture, type Pdf, problemAfter, savePdf, texts } from "./support.ts";

/** Adds notes.txt and checks the saved PDF holds its text on one page. */
async function addNotes(tool: Pdf): Promise<void> {
	const notes = fixture("notes.txt");
	await tool.run("file.add-text", { file: notes });
	const saved = texts(await savePdf(tool));
	expect(saved).toHaveLength(1);
	const text = new TextDecoder().decode(notes.bytes).replace(/\s+/g, " ").trim();
	expect(saved[0]).toContain(text);
}

test("pdf.text.convert", async () => {
	await addNotes(await emptyToolkit());
});

test("pdf.text.invalid", async () => {
	const tool = await emptyToolkit();
	const file = fixture("photo.png");
	const problem = await problemAfter(tool, () => tool.run("file.add-text", { file }));
	expect(problem).toContain("photo.png");
	expect(tool.state().pages).toEqual([]);
	await addNotes(tool);
});
