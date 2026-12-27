import { expect, test } from "vitest";
import {
	type Document,
	makeDocument,
	openDocument,
	pngImage,
	random,
	runForFile,
	savePdf,
	selectPages,
} from "../validation/pdf-toolkit/support.ts";

// Work on long documents, for the time each command takes (docs/harness.md#speed). A test checks
// just enough to know that the command did its work: the validation tests check the rest.

const PAGES = 400;

const long = (name: string, pages = PAGES): Document => makeDocument(random(name), { pages });

test("speed: open and save", async () => {
	const tool = await openDocument(long("speed.open"));
	expect((await savePdf(tool)).pages).toHaveLength(PAGES);
});

test("speed: file.add-pdfs", async () => {
	const tool = await openDocument(long("speed.add"));
	const files = [1, 2].map((n) => long(`speed.add.${n}`).file);
	await tool.run("file.add-pdfs", { files });
	expect(tool.state().pages).toHaveLength(3 * PAGES);
	expect((await savePdf(tool)).pages).toHaveLength(3 * PAGES);
});

test("speed: file.interleave", async () => {
	const tool = await openDocument(long("speed.interleave"));
	await tool.run("file.interleave", { file: long("speed.interleave.other").file });
	expect(tool.state().pages).toHaveLength(2 * PAGES);
});

test("speed: file.split", async () => {
	const tool = await openDocument(long("speed.split", 150));
	expect((await runForFile(tool, "file.split")).bytes.length).toBeGreaterThan(0);
});

test("speed: file.extract", async () => {
	const tool = await openDocument(long("speed.extract"));
	await tool.run("pages.select-all");
	expect((await runForFile(tool, "file.extract")).bytes.length).toBeGreaterThan(0);
});

test("speed: file.save-per-sheet", async () => {
	const tool = await openDocument(long("speed.sheets"));
	const sheets = await runForFile(tool, "file.save-per-sheet", { pages: 2 });
	expect(sheets.bytes.length).toBeGreaterThan(0);
});

test("speed: file.add-images", async () => {
	const values = random("speed.images");
	const files = [1, 2, 3].map((n) => pngImage(`image-${n}.png`, [1600, 1200], values));
	const tool = await openDocument(long("speed.images", 3));
	await tool.run("file.add-images", { files });
	expect((await savePdf(tool)).pages).toHaveLength(6);
});

test("speed: a watermark and page numbers", async () => {
	const tool = await openDocument(long("speed.watermark"));
	await tool.run("document.watermark", { text: "Draft" });
	await tool.run("document.page-numbers");
	expect((await savePdf(tool)).pages).toHaveLength(PAGES);
});

test("speed: commands on every page", async () => {
	const tool = await openDocument(long("speed.pages"));
	await tool.run("pages.select-all");
	await tool.run("pages.rotate-right");
	await tool.run("document.reverse");
	await selectPages(tool, 1);
	await tool.run("pages.delete");
	expect((await savePdf(tool)).pages).toHaveLength(PAGES - 1);
});
