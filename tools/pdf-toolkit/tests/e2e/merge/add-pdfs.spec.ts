import { expect, fixtureFile, test } from "@openware/e2e";

test("adds the pages of several PDFs after the last page and names unreadable files", async ({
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
	await tool.getByRole("menuitem", { name: "Add PDFs" }).click();
	await (await chooser).setFiles([
		fixtureFile("pdf-toolkit", "notes.txt"),
		fixtureFile("pdf-toolkit", "beta.pdf"),
		fixtureFile("pdf-toolkit", "gamma.pdf"),
	]);
	await expect(options).toHaveCount(6);
	await expect(tool.getByRole("alert")).toContainText("notes.txt");
	await expect(options.nth(2)).toHaveAccessibleName(/alpha\.pdf page 3/);
	await expect(options.nth(3)).toHaveAccessibleName(/beta\.pdf page 1/);
	await expect(options.nth(5)).toHaveAccessibleName(/gamma\.pdf page 1/);
});
