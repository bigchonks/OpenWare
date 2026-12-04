import { expect, fixtureFile, test } from "@openware/e2e";

test("opens a PDF, selects pages and saves it", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	await expect(tool.getByText("Open a PDF to see its pages here.")).toBeVisible();
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open PDF", exact: true }).click();
	await (await chooser).setFiles([fixtureFile("pdf-toolkit", "beta.pdf")]);

	const pages = tool.getByRole("listbox", { name: "Pages" }).getByRole("option");
	await expect(pages).toHaveCount(2);
	await expect(tool.getByRole("status", { name: "Document" })).toHaveText("beta.pdf, 2 pages");
	await pages.nth(1).click();
	await expect(pages.nth(1)).toHaveAttribute("aria-selected", "true");
	await expect(pages.nth(0)).toHaveAttribute("aria-selected", "false");

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save PDF", exact: true }).click();
	expect((await download).suggestedFilename()).toBe("beta.pdf");
});
