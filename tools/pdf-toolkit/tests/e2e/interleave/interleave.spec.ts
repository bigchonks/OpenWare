import { expect, fixtureFile, test } from "@openware/e2e";

test("interleaves another PDF's pages with the document's from the File menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("pdf-toolkit");
	const options = tool.getByRole("listbox", { name: "Pages" }).getByRole("option");

	const opener = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await opener).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(options).toHaveCount(3);

	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File" }).click();
	await tool.getByRole("menuitem", { name: "Interleave PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "beta.pdf"));
	await expect(options).toHaveCount(5);
	await expect(options.nth(1)).toHaveAccessibleName(/beta\.pdf page 1/);
	await expect(options.nth(3)).toHaveAccessibleName(/beta\.pdf page 2/);
	await expect(options.nth(4)).toHaveAccessibleName(/alpha\.pdf page 3/);
});
