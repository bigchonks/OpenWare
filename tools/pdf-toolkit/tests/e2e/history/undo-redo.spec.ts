import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary } from "@openware/e2e/documents";

test("undoes and redoes page changes with the buttons and the keyboard", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("pdf-toolkit");
	const pages = tool.getByRole("listbox", { name: "Pages" });
	const tile = (n: number) => pages.getByRole("option", { name: `alpha.pdf page ${n}` });
	const undo = tool.getByRole("button", { name: "Undo" });
	const redo = tool.getByRole("button", { name: "Redo" });

	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(pages.getByRole("option")).toHaveCount(3);
	await expect(undo).toBeDisabled();
	await expect(redo).toBeDisabled();

	await tile(2).click();
	await tool.getByRole("button", { name: "Delete pages" }).click();
	await expect(pages.getByRole("option")).toHaveCount(2);
	await undo.click();
	await expect(pages.getByRole("option")).toHaveCount(3);
	await expect(redo).toBeEnabled();
	await redo.click();
	await expect(tile(2)).toHaveCount(0);

	await tile(1).click();
	await page.keyboard.press("ControlOrMeta+z");
	await expect(pages.getByRole("option")).toHaveCount(3);
	await tile(1).click();
	await page.keyboard.press("ControlOrMeta+Shift+z");
	await expect(pages.getByRole("option")).toHaveCount(2);

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save PDF" }).click();
	const summary = await pdfSummary(await downloadBytes(await download));
	expect(summary.pages).toHaveLength(2);
});
