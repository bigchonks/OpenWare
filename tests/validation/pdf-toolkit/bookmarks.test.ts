import { expect, test } from "vitest";
import { emptyToolkit, fixture, openPdf, outline, savePdf } from "./support.ts";

test("pdf.bookmarks.view", async () => {
	const tool = await emptyToolkit();
	await tool.open([fixture("alpha.pdf")]);
	expect(tool.state().bookmarks).toEqual(["Alpha 1", "Alpha 2", "Alpha 3"]);
});

test("pdf.bookmarks.go-to", async () => {
	const tool = await openPdf();
	await tool.run("bookmarks.go-to", { bookmark: 3 });
	expect(tool.state().selected).toEqual([3]);
});

test("pdf.bookmarks.add", async () => {
	const tool = await openPdf();
	await tool.run("pages.select", { position: 2 });
	await tool.run("bookmarks.add");
	await tool.run("bookmarks.rename", { title: "Summary" });
	expect(outline(await savePdf(tool))).toEqual([
		{ title: "Alpha 1", page: 1 },
		{ title: "Alpha 2", page: 2 },
		{ title: "Summary", page: 2 },
		{ title: "Alpha 3", page: 3 },
	]);
});

test("pdf.bookmarks.rename", async () => {
	const tool = await openPdf();
	await tool.run("bookmarks.go-to", { bookmark: 2 });
	await tool.run("bookmarks.rename", { title: "Overview" });
	expect(outline(await savePdf(tool))).toEqual([
		{ title: "Alpha 1", page: 1 },
		{ title: "Overview", page: 2 },
		{ title: "Alpha 3", page: 3 },
	]);
});

test("pdf.bookmarks.delete", async () => {
	const tool = await openPdf();
	await tool.run("bookmarks.go-to", { bookmark: 2 });
	await tool.run("bookmarks.delete");
	expect(tool.state().bookmarks).toEqual(["Alpha 1", "Alpha 3"]);
	expect(outline(await savePdf(tool))).toEqual([
		{ title: "Alpha 1", page: 1 },
		{ title: "Alpha 3", page: 3 },
	]);
});
