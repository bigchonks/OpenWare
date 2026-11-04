import { expect, fixtureFile, test } from "@suite/e2e";

const FILES = ["alpha.pdf", "beta.pdf", "gamma.pdf"].map((name) =>
	fixtureFile("pdf-toolkit", name),
);

test("reorders and removes files before merging", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Add PDFs" }).click();
	await (await chooser).setFiles(FILES);
	const items = tool.getByRole("list", { name: "Files to merge" }).getByRole("listitem");

	await tool.getByRole("button", { name: "Move gamma.pdf up" }).click();
	await tool.getByRole("button", { name: "Move gamma.pdf up" }).click();
	await expect(items.locator("span")).toHaveText([
		"gamma.pdf, 1 page",
		"alpha.pdf, 3 pages",
		"beta.pdf, 2 pages",
	]);

	await tool.getByRole("button", { name: "Remove beta.pdf" }).click();
	await expect(items.locator("span")).toHaveText(["gamma.pdf, 1 page", "alpha.pdf, 3 pages"]);

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Merge" }).click();
	expect((await download).suggestedFilename()).toBe("merged.pdf");
});
