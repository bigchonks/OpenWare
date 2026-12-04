import { expect, fixtureFile, test } from "@openware/e2e";

test("adds the pages of more PDFs after the last page", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const file = tool.getByRole("button", { name: "File", exact: true });
	const open = page.waitForEvent("filechooser");
	await file.click();
	await tool.getByRole("menuitem", { name: "Open PDF", exact: true }).click();
	await (await open).setFiles([fixtureFile("pdf-toolkit", "gamma.pdf")]);
	const add = page.waitForEvent("filechooser");
	await file.click();
	await tool.getByRole("menuitem", { name: "Add PDFs", exact: true }).click();
	await (await add).setFiles([fixtureFile("pdf-toolkit", "beta.pdf")]);

	const pages = tool.getByRole("listbox", { name: "Pages" }).getByRole("option");
	await expect(pages).toHaveCount(3);
	await expect(pages.nth(2)).toHaveAccessibleName("beta.pdf page 2");
	await expect(tool.getByRole("status", { name: "Document" })).toHaveText("gamma.pdf, 3 pages");
});
