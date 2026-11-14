import { expect, test } from "vitest";
import {
	alpha,
	alphaTiles,
	fixture,
	openPdf,
	pageNames,
	problemAfter,
	savePdf,
	texts,
} from "./support.ts";

const BETA_TILES = ["beta.pdf page 1", "beta.pdf page 2"];
const BETA = ["Beta page 1", "Beta page 2"];

test("pdf.merge.add", async () => {
	const tool = await openPdf();
	await tool.run("file.add-pdfs", { files: [fixture("beta.pdf"), fixture("gamma.pdf")] });
	expect(pageNames(tool)).toEqual([...alphaTiles(1, 2, 3), ...BETA_TILES, "gamma.pdf page 1"]);
	expect(texts(await savePdf(tool))).toEqual([...alpha(1, 2, 3), ...BETA, "Gamma page 1"]);
});

test("pdf.merge.bookmarks", async () => {
	const tool = await openPdf();
	await tool.run("file.add-pdfs", { files: [fixture("beta.pdf")] });
	const saved = await savePdf(tool);
	const bookmarks = saved.bookmarks.map((file) => ({
		title: file.title,
		children: file.children.map(({ title, page }) => ({ title, page })),
	}));
	expect(bookmarks).toEqual([
		{
			title: "alpha.pdf",
			children: [
				{ title: "Alpha 1", page: 1 },
				{ title: "Alpha 2", page: 2 },
				{ title: "Alpha 3", page: 3 },
			],
		},
		{
			title: "beta.pdf",
			children: [
				{ title: "Beta 1", page: 4 },
				{ title: "Beta 2", page: 5 },
			],
		},
	]);
});

test("pdf.merge.invalid", async () => {
	const tool = await openPdf();
	const files = [fixture("notes.txt"), fixture("beta.pdf")];
	const problem = await problemAfter(tool, () => tool.run("file.add-pdfs", { files }));
	expect(problem).toContain("notes.txt");
	expect(pageNames(tool)).toEqual([...alphaTiles(1, 2, 3), ...BETA_TILES]);
	expect(texts(await savePdf(tool))).toEqual([...alpha(1, 2, 3), ...BETA]);
});
