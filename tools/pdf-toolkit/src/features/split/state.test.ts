import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

async function threePages(): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	for (const width of [100, 200, 300]) pdf.addPage([width, 400]);
	return pdf.save();
}

async function widths(bytes: Uint8Array): Promise<number[]> {
	const pdf = await PDFDocument.load(bytes);
	return pdf.getPages().map((page) => page.getWidth());
}

describe("split commands", () => {
	let tool = createSession();

	beforeEach(async () => {
		tool = createSession();
		await tool.open([{ name: "three.pdf", bytes: await threePages() }]);
	});

	it("extracts the selected pages in document order and keeps every page", async () => {
		expect(tool.state().disabled).toContain("file.extract");
		await tool.run("pages.select", { position: 3 });
		await tool.run("pages.select", { position: 1, mode: "toggle" });
		const file = (await tool.run("file.extract")) as HeadlessFile;
		expect(file.name).toBe("three-extract.pdf");
		expect(await widths(file.bytes)).toEqual([100, 300]);
		expect(tool.state().pages).toHaveLength(3);
	});

	it("splits every page into its own PDF in a ZIP named after the document", async () => {
		const file = (await tool.run("file.split")) as HeadlessFile;
		expect(file.name).toBe("three.zip");
		const entries = unzipSync(file.bytes);
		expect(Object.keys(entries).sort()).toEqual(["three-1.pdf", "three-2.pdf", "three-3.pdf"]);
		expect(await widths(entries["three-2.pdf"] ?? new Uint8Array())).toEqual([200]);
	});

	it("is disabled with no document open", () => {
		expect(createSession().state().disabled).toContain("file.split");
	});
});
