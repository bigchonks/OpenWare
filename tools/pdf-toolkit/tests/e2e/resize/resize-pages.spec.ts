import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary } from "@openware/e2e/documents";

test("resizes every page to A5 from the Document menu", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(tool.getByRole("listbox", { name: "Pages" }).getByRole("option")).toHaveCount(3);

	await tool.getByRole("button", { name: "Document" }).click();
	await tool.getByRole("menuitem", { name: "Resize pages" }).click();
	const dialog = tool.getByRole("dialog", { name: "Resize pages" });
	await dialog.getByRole("combobox", { name: "Page size" }).selectOption({ label: "A5" });
	await dialog.getByRole("button", { name: "Apply" }).click();
	await expect(dialog).toBeHidden();

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save PDF" }).click();
	const summary = await pdfSummary(await downloadBytes(await download));
	const sizes = summary.pages.map((sheet) => [Math.round(sheet.width), Math.round(sheet.height)]);
	expect(sizes).toEqual([
		[420, 595],
		[420, 595],
		[420, 595],
	]);
});
