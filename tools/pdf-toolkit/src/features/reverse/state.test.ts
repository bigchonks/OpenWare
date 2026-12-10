import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { createSession } from "../../headless.ts";

it("reverses the order of every page, selected or not", async () => {
	const original = await PDFDocument.create();
	for (const height of [10, 20, 30]) original.addPage([500, height]);
	const tool = createSession();
	await tool.open([{ name: "order.pdf", bytes: await original.save() }]);
	await tool.run("document.reverse");
	expect(tool.state().pages.at(0)?.name).toBe("order.pdf page 3");
	const result = await PDFDocument.load((await tool.save()).bytes);
	expect(result.getPages().map((page) => page.getHeight())).toEqual([30, 20, 10]);
});
