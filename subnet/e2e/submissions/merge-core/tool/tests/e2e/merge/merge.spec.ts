import { expect, fixtureFile, test } from "@suite/e2e";

const FILES = ["alpha.pdf", "beta.pdf", "gamma.pdf"].map((name) =>
	fixtureFile("pdf-toolkit", name),
);

test("lists added files with page counts and merges them", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Add PDFs" }).click();
	await (await chooser).setFiles(FILES);

	const items = tool.getByRole("list", { name: "Files to merge" }).getByRole("listitem");
	await expect(items).toHaveText(["alpha.pdf, 3 pages", "beta.pdf, 2 pages", "gamma.pdf, 1 page"]);

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Merge" }).click();
	expect((await download).suggestedFilename()).toBe("merged.pdf");
});
