import { expect, fixtureFile, test } from "@suite/e2e";

test("extracts the listed pages into a new PDF", async ({ page, openTool }) => {
	const tool = (await openTool("pdf-toolkit")).getByRole("region", { name: "Extract pages" });
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Choose PDF to split" }).click();
	await (await chooser).setFiles([fixtureFile("pdf-toolkit", "alpha.pdf")]);
	await expect(tool.getByText("alpha.pdf, 3 pages")).toBeVisible();

	await tool.getByLabel("Pages to extract").fill("1,3");
	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Extract" }).click();
	const saved = await download;
	expect(saved.suggestedFilename()).toBe("alpha-pages.pdf");

	const chunks: Buffer[] = [];
	for await (const chunk of await saved.createReadStream()) chunks.push(Buffer.from(chunk));
	const pages =
		Buffer.concat(chunks)
			.toString("latin1")
			.match(/\/Type \/Page\b(?!s)/g) ?? [];
	expect(pages).toHaveLength(2);
	await expect(tool.getByRole("status")).toHaveText("Saved alpha-pages.pdf with 2 pages.");
});
