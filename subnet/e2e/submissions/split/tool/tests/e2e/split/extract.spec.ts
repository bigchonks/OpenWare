import { expect, fixtureFile, test } from "@openware/e2e";

test("saves the selected page as a new PDF", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open PDF", exact: true }).click();
	await (await chooser).setFiles([fixtureFile("pdf-toolkit", "beta.pdf")]);

	await tool.getByRole("option", { name: "beta.pdf page 2", exact: true }).click();
	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Extract selected pages", exact: true }).click();
	expect((await download).suggestedFilename()).toBe("beta-pages.pdf");
});
