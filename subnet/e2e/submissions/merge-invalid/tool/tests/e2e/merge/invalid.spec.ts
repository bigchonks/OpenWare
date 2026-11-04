import { expect, fixtureFile, test } from "@suite/e2e";

test("names a file that is not a PDF and keeps the list", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const list = tool.getByRole("list", { name: "Files to merge" }).getByRole("listitem");

	let chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Add PDFs" }).click();
	await (await chooser).setFiles([fixtureFile("pdf-toolkit", "alpha.pdf")]);
	await expect(list).toHaveText(["alpha.pdf, 3 pages"]);

	chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Add PDFs" }).click();
	await (await chooser).setFiles([fixtureFile("pdf-toolkit", "notes.txt")]);
	await expect(tool.getByRole("alert")).toContainText("notes.txt");
	await expect(list).toHaveText(["alpha.pdf, 3 pages"]);
});
