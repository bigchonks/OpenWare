import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary } from "@openware/e2e/documents";

test("opens a PDF, selects its pages and saves it", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const pages = tool.getByRole("listbox", { name: "Pages" });
	const tile = (n: number) => pages.getByRole("option", { name: `alpha.pdf page ${n}` });

	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(tool.getByRole("status", { name: "Document" })).toHaveText("alpha.pdf, 3 pages");
	await expect(pages.getByRole("option")).toHaveCount(3);
	await expect(tile(1)).toHaveAttribute("aria-selected", "false");

	await tile(2).click();
	await tile(1).click({ modifiers: ["Shift"] });
	await expect(tile(1)).toHaveAttribute("aria-selected", "true");
	await expect(tile(2)).toHaveAttribute("aria-selected", "true");
	await expect(tile(3)).toHaveAttribute("aria-selected", "false");

	const broken = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File" }).click();
	await tool.getByRole("menuitem", { name: "Open PDF" }).click();
	await (await broken).setFiles(fixtureFile("pdf-toolkit", "photo.png"));
	await expect(tool.getByRole("alert")).toContainText("photo.png");
	await expect(pages.getByRole("option")).toHaveCount(3);

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save PDF" }).click();
	const summary = await pdfSummary(await downloadBytes(await download));
	expect(summary.pages.map((p) => p.text)).toEqual([
		"Alpha page 1",
		"Alpha page 2",
		"Alpha page 3",
	]);
});
