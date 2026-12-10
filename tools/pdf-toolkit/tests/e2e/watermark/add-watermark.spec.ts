import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary } from "@openware/e2e/documents";

test("stamps the watermark text on every page after asking for missing text", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(tool.getByRole("listbox", { name: "Pages" }).getByRole("option")).toHaveCount(3);

	await tool.getByRole("button", { name: "Document" }).click();
	await tool.getByRole("menuitem", { name: "Add watermark" }).click();
	const dialog = tool.getByRole("dialog", { name: "Add watermark" });
	await dialog.getByRole("button", { name: "Apply" }).click();
	await expect(dialog.getByRole("alert")).toContainText("watermark text");
	await dialog.getByRole("textbox", { name: "Watermark text" }).fill("CONFIDENTIAL");
	await dialog.getByRole("button", { name: "Apply" }).click();
	await expect(dialog).toBeHidden();

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save PDF" }).click();
	const summary = await pdfSummary(await downloadBytes(await download));
	expect(summary.pages).toHaveLength(3);
	for (const sheet of summary.pages) expect(sheet.text).toContain("CONFIDENTIAL");
});
