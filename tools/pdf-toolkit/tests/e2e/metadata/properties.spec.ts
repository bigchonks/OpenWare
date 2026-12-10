import { expect, fixtureFile, test } from "@openware/e2e";
import { downloadBytes, pdfSummary } from "@openware/e2e/documents";

test("shows the title and author and saves edited ones", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	const properties = tool.getByRole("region", { name: "Properties" });
	await expect(properties.getByRole("textbox", { name: "Title" })).toHaveValue("Alpha");
	await expect(properties.getByRole("textbox", { name: "Author" })).toHaveValue("Suite Fixtures");

	await properties.getByRole("textbox", { name: "Title" }).fill("Quarterly report");
	await properties.getByRole("textbox", { name: "Author" }).fill("Finance");
	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save PDF" }).click();
	const summary = await pdfSummary(await downloadBytes(await download));
	expect(summary.title).toBe("Quarterly report");
	expect(summary.author).toBe("Finance");
	expect(summary.pages).toHaveLength(3);
});
