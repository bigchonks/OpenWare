import { expect, fixtureFile, test } from "@openware/e2e";

test("saves every page as its own PDF in one ZIP", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open PDF", exact: true }).click();
	await (await chooser).setFiles([fixtureFile("pdf-toolkit", "beta.pdf")]);

	await expect(tool.getByRole("option", { name: "beta.pdf page 2", exact: true })).toBeVisible();
	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Split into single pages", exact: true }).click();
	expect((await download).suggestedFilename()).toBe("beta-pages.zip");
});
