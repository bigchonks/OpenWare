import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary } from "@openware/e2e/documents";

test("deletes the selected pages with the button and the Delete key", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("pdf-toolkit");
	const pages = tool.getByRole("listbox", { name: "Pages" });
	const tile = (n: number) => pages.getByRole("option", { name: `alpha.pdf page ${n}` });
	const remove = tool.getByRole("button", { name: "Delete pages" });

	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(pages.getByRole("option")).toHaveCount(3);
	await expect(remove).toBeDisabled();

	await tile(2).click();
	await remove.click();
	await expect(pages.getByRole("option")).toHaveCount(2);
	await tile(3).click();
	await page.keyboard.press("Delete");
	await expect(pages.getByRole("option")).toHaveCount(1);
	await expect(tile(1)).toBeVisible();

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save PDF" }).click();
	const summary = await pdfSummary(await downloadBytes(await download));
	expect(summary.pages).toHaveLength(1);
});
