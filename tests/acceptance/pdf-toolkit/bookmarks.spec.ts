import { expect, test } from "@openware/e2e";
import type { PdfSummary } from "@openware/e2e/documents";
import {
	alphaTiles,
	button,
	expectPages,
	expectSelected,
	openPdf,
	pageTile,
	savePdf,
	type Tool,
} from "./support.ts";

function region(tool: Tool) {
	return tool.getByRole("region", { name: "Bookmarks", exact: true });
}

function list(tool: Tool) {
	return region(tool).getByRole("listbox", { name: "Bookmarks", exact: true });
}

function bookmarks(tool: Tool) {
	return list(tool).getByRole("option");
}

function bookmark(tool: Tool, title: string) {
	return list(tool).getByRole("option", { name: new RegExp(`^${title}\\b`) });
}

function nameBox(tool: Tool) {
	return region(tool).getByRole("textbox", { name: "Bookmark name", exact: true });
}

function outline(saved: PdfSummary) {
	return saved.bookmarks.map(({ title, page }) => ({ title, page }));
}

async function expectBookmarks(tool: Tool, titles: string[]): Promise<void> {
	await expect(bookmarks(tool)).toHaveCount(titles.length);
	for (const [index, title] of titles.entries()) {
		await expect(bookmarks(tool).nth(index)).toHaveAccessibleName(new RegExp(`^${title}\\b`));
	}
}

test("pdf.bookmarks.view", async ({ page }) => {
	const tool = await openPdf(page);
	await expectBookmarks(tool, ["Alpha 1", "Alpha 2", "Alpha 3"]);
});

test("pdf.bookmarks.go-to", async ({ page }) => {
	const tool = await openPdf(page);
	await bookmark(tool, "Alpha 3").click();
	await expectSelected(tool, "alpha.pdf page 3", true);
	await expectSelected(tool, "alpha.pdf page 1", false);
	await expectSelected(tool, "alpha.pdf page 2", false);
});

test("pdf.bookmarks.add", async ({ page }) => {
	const tool = await openPdf(page);
	await expect(button(region(tool), "Add bookmark")).toBeDisabled();
	await pageTile(tool, "alpha.pdf page 2").click();
	await button(region(tool), "Add bookmark").click();
	await expect(nameBox(tool)).toBeFocused();
	await nameBox(tool).fill("Summary");
	await nameBox(tool).press("Enter");
	await expect(nameBox(tool)).toHaveCount(0);
	expect(outline(await savePdf(page, tool))).toEqual([
		{ title: "Alpha 1", page: 1 },
		{ title: "Alpha 2", page: 2 },
		{ title: "Summary", page: 2 },
		{ title: "Alpha 3", page: 3 },
	]);
});

test("pdf.bookmarks.rename", async ({ page }) => {
	const tool = await openPdf(page);
	await bookmark(tool, "Alpha 2").click();
	await bookmark(tool, "Alpha 2").press("F2");
	await expect(nameBox(tool)).toBeFocused();
	await nameBox(tool).fill("Overview");
	await nameBox(tool).press("Enter");
	expect(outline(await savePdf(page, tool))).toEqual([
		{ title: "Alpha 1", page: 1 },
		{ title: "Overview", page: 2 },
		{ title: "Alpha 3", page: 3 },
	]);
});

test("pdf.bookmarks.delete", async ({ page }) => {
	const tool = await openPdf(page);
	await expect(button(region(tool), "Delete bookmark")).toBeDisabled();
	await bookmark(tool, "Alpha 2").click();
	await bookmark(tool, "Alpha 2").press("Delete");
	await expectBookmarks(tool, ["Alpha 1", "Alpha 3"]);
	await expectPages(tool, alphaTiles(1, 2, 3));
	expect(outline(await savePdf(page, tool))).toEqual([
		{ title: "Alpha 1", page: 1 },
		{ title: "Alpha 3", page: 3 },
	]);
});
