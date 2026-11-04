import type { Download, Locator, Page } from "@playwright/test";
import { expect, fixtureFile, test } from "@suite/e2e";

async function openAlpha(page: Page, tool: Locator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Choose PDF to rotate" }).click();
	await (await chooser).setFiles([fixtureFile("pdf-toolkit", "alpha.pdf")]);
	await expect(tool.getByRole("checkbox")).toHaveCount(3);
}

async function rotationsSaved(page: Page, tool: Locator): Promise<string[]> {
	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Rotate and save" }).click();
	const saved: Download = await download;
	expect(saved.suggestedFilename()).toBe("alpha-rotated.pdf");
	const chunks: Buffer[] = [];
	for await (const chunk of await saved.createReadStream()) chunks.push(Buffer.from(chunk));
	return (
		Buffer.concat(chunks)
			.toString("latin1")
			.match(/\/Rotate \d+/g) ?? []
	);
}

test("rotates every page 90 degrees clockwise", async ({ page, openTool }) => {
	const tool = (await openTool("pdf-toolkit")).getByRole("region", { name: "Rotate pages" });
	await openAlpha(page, tool);
	expect(await rotationsSaved(page, tool)).toEqual(["/Rotate 90", "/Rotate 90", "/Rotate 90"]);
	await expect(tool.getByRole("status")).toHaveText(
		"Saved alpha-rotated.pdf with 3 of 3 pages rotated.",
	);
});

test("rotates only the page left checked", async ({ page, openTool }) => {
	const tool = (await openTool("pdf-toolkit")).getByRole("region", { name: "Rotate pages" });
	await openAlpha(page, tool);
	await tool.getByRole("checkbox", { name: "Page 1" }).uncheck();
	await tool.getByRole("checkbox", { name: "Page 3" }).uncheck();
	const rotations = await rotationsSaved(page, tool);
	expect(rotations.filter((entry) => entry !== "/Rotate 0")).toEqual(["/Rotate 90"]);
	await expect(tool.getByRole("status")).toHaveText(
		"Saved alpha-rotated.pdf with 1 of 3 pages rotated.",
	);
});
