import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

async function threePages(): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	for (const size of [100, 200, 300]) pdf.addPage([size, size]);
	return pdf.save();
}

describe("workspace commands", () => {
	let tool = createSession();

	beforeEach(async () => {
		tool = createSession();
		await tool.open([{ name: "three.pdf", bytes: await threePages() }]);
	});

	it("opens a PDF with its pages in order and none selected", () => {
		expect(tool.state().name).toBe("three.pdf");
		expect(tool.state().pages.map((page) => page.name)).toEqual([
			"three.pdf page 1",
			"three.pdf page 2",
			"three.pdf page 3",
		]);
		expect(tool.state().selected).toEqual([]);
	});

	it("names a file it cannot read and keeps the open document", async () => {
		const notes = { name: "notes.txt", bytes: new TextEncoder().encode("Notes") };
		await expect(tool.open([notes])).rejects.toThrow("notes.txt");
		expect(tool.state().problem).toContain("notes.txt");
		expect(tool.state().name).toBe("three.pdf");
	});

	it("selects a range from the last chosen page and toggles one page", async () => {
		await tool.run("pages.select", { position: 1 });
		await tool.run("pages.select", { position: 3, mode: "range" });
		await tool.run("pages.select", { position: 2, mode: "toggle" });
		expect(tool.state().selected).toEqual([1, 3]);
	});

	it("selects every page", async () => {
		await tool.run("pages.select", { position: 2 });
		await tool.run("pages.select-all");
		expect(tool.state().selected).toEqual([1, 2, 3]);
	});

	it("saves the pages in order", async () => {
		const saved = await PDFDocument.load((await tool.save()).bytes);
		expect(saved.getPages().map((page) => page.getWidth())).toEqual([100, 200, 300]);
	});

	it("starts a new session with no document open", () => {
		tool = createSession();
		expect(tool.state().name).toBeNull();
		expect(tool.state().disabled).toContain("save");
	});
});
