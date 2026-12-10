import { expect, fixtureFile, test } from "@openware/e2e";

test("reverses the order of every page from the Document menu", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const pages = tool.getByRole("listbox", { name: "Pages" });

	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(pages.getByRole("option")).toHaveCount(3);

	await tool.getByRole("button", { name: "Document" }).click();
	await tool.getByRole("menuitem", { name: "Reverse page order" }).click();
	await expect(pages.getByRole("option").first()).toHaveAccessibleName(/alpha\.pdf page 3/);
	await expect(pages.getByRole("option").last()).toHaveAccessibleName(/alpha\.pdf page 1/);
});
