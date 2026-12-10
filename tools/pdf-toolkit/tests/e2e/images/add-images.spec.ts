import { expect, fixtureFile, test } from "@openware/e2e";

test("adds an image as a page from the File menu with no document open", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("pdf-toolkit");
	const options = tool.getByRole("listbox", { name: "Pages" }).getByRole("option");

	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File" }).click();
	await tool.getByRole("menuitem", { name: "Add images" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "photo.png"));
	await expect(options).toHaveCount(1);
	await expect(options.first()).toHaveAccessibleName(/photo\.png page 1/);
});
