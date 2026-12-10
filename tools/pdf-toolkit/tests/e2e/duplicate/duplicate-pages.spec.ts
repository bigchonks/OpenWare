import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary } from "@openware/e2e/documents";

test("duplicates the selected pages right after each one", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const pages = tool.getByRole("listbox", { name: "Pages" });
	const duplicate = tool.getByRole("button", { name: "Duplicate pages" });

	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(pages.getByRole("option")).toHaveCount(3);
	await expect(duplicate).toBeDisabled();

	await pages.getByRole("option", { name: "alpha.pdf page 1" }).click();
	await pages.getByRole("option", { name: "alpha.pdf page 3" }).click({ modifiers: ["Control"] });
	await duplicate.click();
	const names = [
		"alpha.pdf page 1",
		"alpha.pdf page 1 copy",
		"alpha.pdf page 2",
		"alpha.pdf page 3",
		"alpha.pdf page 3 copy",
	];
	await expect(pages.getByRole("option")).toHaveCount(names.length);
	for (const [index, name] of names.entries()) {
		await expect(pages.getByRole("option").nth(index)).toHaveAccessibleName(name);
	}

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save PDF" }).click();
	const summary = await pdfSummary(await downloadBytes(await download));
	expect(summary.pages.map((p) => p.text)).toEqual([
		"Alpha page 1",
		"Alpha page 1",
		"Alpha page 2",
		"Alpha page 3",
		"Alpha page 3",
	]);
});
