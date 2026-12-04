import { expect, test } from "@openware/e2e";
import { addFromMenu, alpha, alphaTiles, expectPages, openPdf, savePdf, texts } from "./support.ts";

test("pdf.merge.add", async ({ page }) => {
	const tool = await openPdf(page);
	await addFromMenu(page, tool, "Add PDFs", ["beta.pdf", "gamma.pdf"]);
	await expectPages(tool, [
		...alphaTiles(1, 2, 3),
		"beta.pdf page 1",
		"beta.pdf page 2",
		"gamma.pdf page 1",
	]);
	expect(texts(await savePdf(page, tool))).toEqual([
		...alpha(1, 2, 3),
		"Beta page 1",
		"Beta page 2",
		"Gamma page 1",
	]);
});

test("pdf.merge.bookmarks", async ({ page }) => {
	const tool = await openPdf(page);
	await addFromMenu(page, tool, "Add PDFs", ["beta.pdf"]);
	await expectPages(tool, [...alphaTiles(1, 2, 3), "beta.pdf page 1", "beta.pdf page 2"]);
	const saved = await savePdf(page, tool);
	const outline = saved.bookmarks.map((file) => ({
		title: file.title,
		children: file.children.map(({ title, page: target }) => ({ title, page: target })),
	}));
	expect(outline).toEqual([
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

test("pdf.merge.invalid", async ({ page }) => {
	const tool = await openPdf(page);
	await addFromMenu(page, tool, "Add PDFs", ["notes.txt", "beta.pdf"]);
	await expect(tool.getByRole("alert")).toContainText("notes.txt");
	await expectPages(tool, [...alphaTiles(1, 2, 3), "beta.pdf page 1", "beta.pdf page 2"]);
	expect(texts(await savePdf(page, tool))).toEqual([
		...alpha(1, 2, 3),
		"Beta page 1",
		"Beta page 2",
	]);
});
