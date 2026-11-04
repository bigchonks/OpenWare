import { expect, fixtureFile, test } from "@suite/e2e";

test("saves the PDF with its pages in reverse order", async ({ page, openTool }) => {
	const tool = (await openTool("pdf-toolkit")).getByRole("region", { name: "Reverse page order" });
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Choose PDF to reverse" }).click();
	await (await chooser).setFiles([fixtureFile("pdf-toolkit", "alpha.pdf")]);

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Reverse alpha.pdf and save" }).click();
	expect((await download).suggestedFilename()).toBe("alpha-reversed.pdf");
	await expect(tool.getByRole("status")).toHaveText(
		"Saved alpha-reversed.pdf: the last of its 3 pages now comes first.",
	);
});
