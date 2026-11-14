import { expect, test } from "vitest";
import { openPdf, savePdf, texts } from "./support.ts";

async function expectResized(size: string, expected: [number, number]): Promise<void> {
	const tool = await openPdf();
	await tool.run("document.resize", { size });
	const saved = await savePdf(tool);
	const sizes = saved.pages.map((page) => [Math.round(page.width), Math.round(page.height)]);
	expect(sizes).toEqual([expected, expected, expected]);
	for (const [index, text] of texts(saved).entries())
		expect(text).toContain(`Alpha page ${index + 1}`);
}

test("pdf.resize.a4", async () => {
	await expectResized("A4", [595, 842]);
});

test("pdf.resize.a5", async () => {
	await expectResized("A5", [420, 595]);
});
