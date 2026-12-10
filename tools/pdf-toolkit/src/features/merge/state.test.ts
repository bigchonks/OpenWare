import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

async function pdf(name: string, count: number) {
	const doc = await PDFDocument.create();
	for (let index = 0; index < count; index++) doc.addPage([100, 100]);
	return { name, bytes: await doc.save() };
}

const NOT_A_PDF = { name: "notes.txt", bytes: new TextEncoder().encode("plain text") };

describe("file.add-pdfs", () => {
	let tool = createSession();

	beforeEach(() => {
		tool = createSession();
	});

	const names = () => tool.state().pages.map((page) => page.name);

	it("starts a document with the first file and adds the others after it, in order", async () => {
		await tool.run("file.add-pdfs", { files: [await pdf("one.pdf", 1), await pdf("two.pdf", 2)] });
		expect(tool.state().name).toBe("one.pdf");
		expect(names()).toEqual(["one.pdf page 1", "two.pdf page 1", "two.pdf page 2"]);
		const saved = await PDFDocument.load((await tool.save()).bytes);
		expect(saved.getPageCount()).toBe(3);
	});

	it("names a file it cannot read, still adds the others and rejects", async () => {
		await tool.open([await pdf("one.pdf", 1)]);
		const files = [NOT_A_PDF, await pdf("two.pdf", 1)];
		await expect(tool.run("file.add-pdfs", { files })).rejects.toThrow("notes.txt");
		expect(tool.state().problem).toContain("notes.txt");
		expect(names()).toEqual(["one.pdf page 1", "two.pdf page 1"]);
	});

	it("clears the alert once every file is read", async () => {
		await tool.open([await pdf("one.pdf", 1)]);
		await tool.run("file.add-pdfs", { files: [NOT_A_PDF] }).catch(() => undefined);
		await tool.run("file.add-pdfs", { files: [await pdf("two.pdf", 1)] });
		expect(tool.state().problem).toBeNull();
	});
});
