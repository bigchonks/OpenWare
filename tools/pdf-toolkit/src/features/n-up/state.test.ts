import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

async function sheetSizes(file: HeadlessFile): Promise<number[][]> {
	const pdf = await PDFDocument.load(file.bytes);
	return pdf.getPages().map((page) => [page.getWidth(), page.getHeight()]);
}

describe("file.save-per-sheet", () => {
	let tool = createSession();

	beforeEach(async () => {
		tool = createSession();
		const original = await PDFDocument.create();
		for (const text of ["One", "Two", "Three"]) original.addPage([600, 800]).drawText(text);
		await tool.open([{ name: "report.pdf", bytes: await original.save() }]);
	});

	it("puts two pages side by side on each landscape sheet and leaves the document as it is", async () => {
		const file = (await tool.run("file.save-per-sheet", { pages: 2 })) as HeadlessFile;
		expect(file.name).toBe("report-2-up.pdf");
		expect(await sheetSizes(file)).toEqual([
			[800, 600],
			[800, 600],
		]);
		expect(tool.state().pages).toHaveLength(3);
	});

	it("fits four pages on one sheet and rejects a count that is not an option", async () => {
		const file = (await tool.run("file.save-per-sheet", { pages: 4 })) as HeadlessFile;
		expect(await sheetSizes(file)).toHaveLength(1);
		await expect(tool.run("file.save-per-sheet", { pages: 3 })).rejects.toThrow(/not a Pages/);
	});
});
