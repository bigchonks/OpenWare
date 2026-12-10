import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

async function savedSizes(tool: ReturnType<typeof createSession>): Promise<number[][]> {
	const pdf = await PDFDocument.load((await tool.save()).bytes);
	return pdf.getPages().map((page) => [page.getWidth(), page.getHeight()]);
}

describe("document.resize", () => {
	let tool = createSession();

	beforeEach(async () => {
		tool = createSession();
		const original = await PDFDocument.create();
		original.addPage([612, 792]).drawText("Letter");
		original.addPage([842, 595]);
		await tool.open([{ name: "mixed.pdf", bytes: await original.save() }]);
	});

	it("gives every page the chosen size when the PDF is saved", async () => {
		await tool.run("document.resize", { size: "A5" });
		expect(tool.state().pages).toHaveLength(2);
		expect(await savedSizes(tool)).toEqual([
			[420, 595],
			[420, 595],
		]);
	});

	it("rejects a size that is not one of the options and keeps the pages as they were", async () => {
		await expect(tool.run("document.resize", { size: "Tabloid" })).rejects.toThrow(/page size/);
		expect(await savedSizes(tool)).toEqual([
			[612, 792],
			[842, 595],
		]);
	});
});
