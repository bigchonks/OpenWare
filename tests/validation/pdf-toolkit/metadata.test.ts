import { expect, test } from "vitest";
import { emptyToolkit, makeDocument, openDocument, random, savePdf, word } from "./support.ts";

test("pdf.metadata.view", async () => {
	const document = makeDocument(random("pdf.metadata.view"));
	const tool = await emptyToolkit();
	await tool.open([document.file]);
	expect(tool.state().title).toBe(document.title);
	expect(tool.state().author).toBe(document.author);
});

test("pdf.metadata.edit", async () => {
	const values = random("pdf.metadata.edit");
	const document = makeDocument(values);
	const title = `${word(values, [document.word])} report`;
	const tool = await openDocument(document);
	await tool.run("metadata.set", { title });
	const saved = await savePdf(tool);
	expect(saved.title).toBe(title);
	expect(saved.pages).toHaveLength(document.pages);
});
