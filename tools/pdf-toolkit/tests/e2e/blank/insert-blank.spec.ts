import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary } from "@openware/e2e/documents";

test("inserts a blank page the size of the selected page after it", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const pages = tool.getByRole("listbox", { name: "Pages" });
	const insert = tool.getByRole("button", { name: "Insert blank page" });

	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(pages.getByRole("option")).toHaveCount(3);
	await expect(insert).toBeDisabled();

	await pages.getByRole("option", { name: "alpha.pdf page 2" }).click();
	await insert.click();
	const names = ["alpha.pdf page 1", "alpha.pdf page 2", "Blank page 1", "alpha.pdf page 3"];
	await expect(pages.getByRole("option")).toHaveCount(names.length);
	for (const [index, name] of names.entries()) {
		await expect(pages.getByRole("option").nth(index)).toHaveAccessibleName(name);
	}

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save PDF" }).click();
	const summary = await pdfSummary(await downloadBytes(await download));
	expect(summary.pages.map((p) => p.text)).toEqual([
		"Alpha page 1",
		"Alpha page 2",
		"",
		"Alpha page 3",
	]);
	expect([summary.pages[2]?.width, summary.pages[2]?.height]).toEqual([
		summary.pages[1]?.width,
		summary.pages[1]?.height,
	]);
});
