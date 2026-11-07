import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@suite/e2e";
import { alpha, button, chooseFiles, openFeature, savedPdf, texts } from "./support.ts";

const REGION = "Merge PDFs";
const FILES = ["alpha.pdf", "beta.pdf", "gamma.pdf"];

function items(panel: Locator): Locator {
	return panel.getByRole("list", { name: "Files to merge", exact: true }).getByRole("listitem");
}

/** An item that names the file and its page count, as in "alpha.pdf, 3 pages". */
function listed(name: string, pages: number): RegExp {
	return new RegExp(`${name.replace(".", "\\.")}\\b.*\\b${pages} pages?\\b`);
}

async function mergeList(page: Page, names: string[]): Promise<Locator> {
	const panel = await openFeature(page, REGION);
	await chooseFiles(page, button(panel, "Add PDFs"), names);
	await expect(items(panel)).toHaveCount(names.length);
	return panel;
}

test("pdf.merge.open-many", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	await chooseFiles(page, button(panel, "Add PDFs"), FILES);
	await expect(items(panel)).toHaveText([
		listed("alpha.pdf", 3),
		listed("beta.pdf", 2),
		listed("gamma.pdf", 1),
	]);
});

test("pdf.merge.output", async ({ page }) => {
	const panel = await mergeList(page, FILES);
	const merged = await savedPdf(page, panel, "Merge");
	expect(texts(merged)).toEqual([...alpha(1, 2, 3), "Beta page 1", "Beta page 2", "Gamma page 1"]);
});

test("pdf.merge.reorder", async ({ page }) => {
	const panel = await mergeList(page, FILES);
	await button(panel, "Move gamma.pdf up").click();
	await button(panel, "Move gamma.pdf up").click();
	const merged = await savedPdf(page, panel, "Merge");
	expect(texts(merged)).toEqual(["Gamma page 1", ...alpha(1, 2, 3), "Beta page 1", "Beta page 2"]);
});

test("pdf.merge.remove", async ({ page }) => {
	const panel = await mergeList(page, FILES);
	await button(panel, "Remove beta.pdf").click();
	await expect(items(panel)).toHaveCount(2);
	const pages = texts(await savedPdf(page, panel, "Merge"));
	expect(pages).toHaveLength(4);
	expect(pages.filter((text) => text.includes("Beta"))).toEqual([]);
});

test("pdf.merge.bookmarks", async ({ page }) => {
	const panel = await mergeList(page, ["alpha.pdf", "beta.pdf"]);
	const merged = await savedPdf(page, panel, "Merge");
	const outline = merged.bookmarks.map((file) => ({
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
	const panel = await mergeList(page, ["alpha.pdf"]);
	await chooseFiles(page, button(panel, "Add PDFs"), ["notes.txt"]);
	await expect(panel.getByRole("alert")).toContainText("notes.txt");
	await expect(items(panel)).toHaveText([listed("alpha.pdf", 3)]);
	expect(texts(await savedPdf(page, panel, "Merge"))).toEqual(alpha(1, 2, 3));
});
