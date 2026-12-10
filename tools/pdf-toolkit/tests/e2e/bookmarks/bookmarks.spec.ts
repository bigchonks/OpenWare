import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary } from "@openware/e2e/documents";

test("goes to, adds, renames and deletes bookmarks and saves them", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const pages = tool.getByRole("listbox", { name: "Pages" });
	const tile = (n: number) => pages.getByRole("option", { name: `alpha.pdf page ${n}` });
	const region = tool.getByRole("region", { name: "Bookmarks" });
	const list = region.getByRole("listbox", { name: "Bookmarks" });
	const item = (title: string) => list.getByRole("option", { name: new RegExp(`^${title}\\b`) });
	const nameBox = region.getByRole("textbox", { name: "Bookmark name" });

	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(list.getByRole("option")).toHaveCount(3);
	await expect(region.getByRole("button", { name: "Add bookmark" })).toBeDisabled();

	await item("Alpha 3").click();
	await expect(tile(3)).toHaveAttribute("aria-selected", "true");
	await expect(tile(1)).toHaveAttribute("aria-selected", "false");

	await tile(1).click();
	await region.getByRole("button", { name: "Add bookmark" }).click();
	await expect(nameBox).toBeFocused();
	await nameBox.fill("Intro");
	await nameBox.press("Enter");

	await item("Alpha 2").dblclick();
	await nameBox.fill("Overview");
	await nameBox.press("Enter");

	await item("Alpha 3").click();
	await region.getByRole("button", { name: "Delete bookmark" }).click();

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save PDF" }).click();
	const summary = await pdfSummary(await downloadBytes(await download));
	expect(summary.bookmarks.map(({ title, page: at }) => ({ title, page: at }))).toEqual([
		{ title: "Alpha 1", page: 1 },
		{ title: "Intro", page: 1 },
		{ title: "Overview", page: 2 },
	]);
});
