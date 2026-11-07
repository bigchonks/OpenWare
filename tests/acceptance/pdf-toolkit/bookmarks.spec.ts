import { expect, test } from "@suite/e2e";
import { button, chooseFile, openFeature, savedPdf } from "./support.ts";

const REGION = "Bookmarks";

test("pdf.bookmarks.view", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	await chooseFile(page, panel, "Choose PDF for bookmarks", "alpha.pdf");
	const items = panel.getByRole("list", { name: "Bookmarks", exact: true }).getByRole("listitem");
	await expect(items).toHaveText(
		[1, 2, 3].map((n) => new RegExp(`Alpha ${n}\\b.*\\bpage ${n}\\b`, "i")),
	);
});

test("pdf.bookmarks.per-page", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	await chooseFile(page, panel, "Choose PDF for bookmarks", "alpha.pdf");
	await button(panel, "Bookmark every page").click();
	const saved = await savedPdf(page, panel, "Save bookmarks");
	expect(saved.bookmarks.map(({ title, page: target }) => ({ title, page: target }))).toEqual([
		{ title: "Page 1", page: 1 },
		{ title: "Page 2", page: 2 },
		{ title: "Page 3", page: 3 },
	]);
});
