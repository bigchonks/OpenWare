import { expect, test } from "@suite/e2e";
import { button, openPdf, savePdf, type Tool } from "./support.ts";

function region(tool: Tool) {
	return tool.getByRole("region", { name: "Bookmarks", exact: true });
}

test("pdf.bookmarks.view", async ({ page }) => {
	const tool = await openPdf(page);
	const items = region(tool)
		.getByRole("list", { name: "Bookmarks", exact: true })
		.getByRole("listitem");
	await expect(items).toHaveText(
		[1, 2, 3].map((n) => new RegExp(`Alpha ${n}\\b.*\\bpage ${n}\\b`, "i")),
	);
});

test("pdf.bookmarks.per-page", async ({ page }) => {
	const tool = await openPdf(page);
	await button(region(tool), "Bookmark every page").click();
	const saved = await savePdf(page, tool);
	expect(saved.bookmarks.map(({ title, page: target }) => ({ title, page: target }))).toEqual([
		{ title: "Page 1", page: 1 },
		{ title: "Page 2", page: 2 },
		{ title: "Page 3", page: 3 },
	]);
});
