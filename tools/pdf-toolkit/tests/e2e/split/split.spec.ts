import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary, zipEntries } from "@openware/e2e/documents";

test("extracts the selected pages and splits every page into its own file", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	const options = tool.getByRole("listbox", { name: "Pages" }).getByRole("option");
	await expect(options).toHaveCount(3);

	await options.nth(2).click();
	const extract = page.waitForEvent("download");
	await tool.getByRole("button", { name: "File" }).click();
	await tool.getByRole("menuitem", { name: "Extract selected pages" }).click();
	const extracted = await pdfSummary(await downloadBytes(await extract));
	expect(extracted.pages).toHaveLength(1);
	expect(extracted.pages[0]?.text).toContain("Alpha page 3");
	await expect(options).toHaveCount(3);

	const split = page.waitForEvent("download");
	await tool.getByRole("button", { name: "File" }).click();
	await tool.getByRole("menuitem", { name: "Split into single pages" }).click();
	const entries = zipEntries(await downloadBytes(await split));
	expect(entries.map((entry) => entry.name).sort()).toEqual([
		"alpha-1.pdf",
		"alpha-2.pdf",
		"alpha-3.pdf",
	]);
});
