import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { createSession } from "../../headless.ts";

async function contentSize(bytes: Uint8Array): Promise<number[]> {
	const pdf = await PDFDocument.load(bytes);
	return pdf.getPages().map((page) => page.node.normalizedEntries().Contents?.size() ?? 0);
}

it("makes Save PDF draw on every page, and only once asked", async () => {
	const original = await PDFDocument.create();
	for (const height of [100, 200]) original.addPage([300, height]);
	const tool = createSession();
	await tool.open([{ name: "two.pdf", bytes: await original.save() }]);
	expect(await contentSize((await tool.save()).bytes)).toEqual([0, 0]);
	await tool.run("document.page-numbers");
	const numbered = await contentSize((await tool.save()).bytes);
	expect(numbered.every((size) => size > 0)).toBe(true);
});
