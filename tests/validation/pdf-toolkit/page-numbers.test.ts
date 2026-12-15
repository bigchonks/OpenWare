import { expect, test } from "vitest";
import { makeDocument, openDocument, random, savePdf, texts } from "./support.ts";

test("pdf.page-numbers.add", async () => {
	const document = makeDocument(random("pdf.page-numbers.add"));
	const tool = await openDocument(document);
	await tool.run("document.page-numbers");
	const pages = texts(await savePdf(tool));
	expect(pages).toHaveLength(document.pages);
	for (const [index, text] of pages.entries()) {
		expect(text).toContain(`Page ${index + 1} of ${document.pages}`);
	}
});
