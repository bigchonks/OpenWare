import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary } from "@openware/e2e/documents";

test("rotates only the selected pages and saves the rotation", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const pages = tool.getByRole("listbox", { name: "Pages" });
	const tile = (n: number) => pages.getByRole("option", { name: `alpha.pdf page ${n}` });
	const left = tool.getByRole("button", { name: "Rotate left" });
	const right = tool.getByRole("button", { name: "Rotate right" });

	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(pages.getByRole("option")).toHaveCount(3);
	await expect(left).toBeDisabled();
	await expect(right).toBeDisabled();

	await tile(1).click();
	await left.click();
	await tile(3).click();
	await right.click();
	await right.click();

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save PDF" }).click();
	const summary = await pdfSummary(await downloadBytes(await download));
	expect(summary.pages.map((p) => p.rotation)).toEqual([270, 0, 180]);
});
