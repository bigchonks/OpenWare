import { expect, fixtureFile, test } from "@openware/e2e";

test("reverses the open document's pages", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open PDF", exact: true }).click();
	await (await chooser).setFiles([fixtureFile("pdf-toolkit", "beta.pdf")]);
	const pages = tool.getByRole("listbox", { name: "Pages" }).getByRole("option");
	await expect(pages).toHaveCount(2);

	await tool.getByRole("button", { name: "Document", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Reverse page order", exact: true }).click();
	await expect(pages.nth(0)).toHaveAccessibleName("beta.pdf page 2");
	await expect(pages.nth(1)).toHaveAccessibleName("beta.pdf page 1");
});
