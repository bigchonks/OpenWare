import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary } from "@openware/e2e/documents";

test("numbers every page of the saved PDF", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(tool.getByRole("listbox", { name: "Pages" }).getByRole("option")).toHaveCount(3);

	await tool.getByRole("button", { name: "Document" }).click();
	await tool.getByRole("menuitem", { name: "Add page numbers" }).click();

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save PDF" }).click();
	const summary = await pdfSummary(await downloadBytes(await download));
	expect(summary.pages).toHaveLength(3);
	for (const [index, pdfPage] of summary.pages.entries()) {
		expect(pdfPage.text).toContain(`Alpha page ${index + 1}`);
		expect(pdfPage.text).toContain(`Page ${index + 1} of 3`);
	}
});
