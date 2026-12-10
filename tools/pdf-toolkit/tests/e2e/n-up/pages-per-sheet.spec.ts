import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary } from "@openware/e2e/documents";

test("saves two pages on each landscape sheet and keeps the document as it is", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	const options = tool.getByRole("listbox", { name: "Pages" }).getByRole("option");
	await expect(options).toHaveCount(3);

	await tool.getByRole("button", { name: "File" }).click();
	await tool.getByRole("menuitem", { name: "Save pages per sheet" }).click();
	const dialog = tool.getByRole("dialog", { name: "Pages per sheet" });
	await dialog.getByRole("combobox", { name: "Pages per sheet" }).selectOption({ label: "2" });
	const download = page.waitForEvent("download");
	await dialog.getByRole("button", { name: "Save" }).click();
	const saved = await pdfSummary(await downloadBytes(await download));

	expect(saved.pages).toHaveLength(2);
	expect(saved.pages[0]?.text).toContain("Alpha page 1");
	expect(saved.pages[0]?.text).toContain("Alpha page 2");
	expect(saved.pages[1]?.text).toContain("Alpha page 3");
	await expect(dialog).toBeHidden();
	await expect(options).toHaveCount(3);
});
