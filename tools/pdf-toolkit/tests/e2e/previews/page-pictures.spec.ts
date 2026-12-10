import { expect, fixtureFile, test } from "@openware/e2e";

test("shows a picture of each page that turns and grows with the slider", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("pdf-toolkit");
	const pages = tool.getByRole("listbox", { name: "Pages" });

	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	const tile = pages.getByRole("option", { name: "alpha.pdf page 1", exact: true });
	const picture = tile.locator("canvas");
	await expect(picture).toBeVisible();
	await expect
		.poll(() => picture.evaluate((canvas: HTMLCanvasElement) => canvas.width))
		.toBeGreaterThan(0);
	const before = await picture.boundingBox();
	expect(before?.width ?? 0).toBeGreaterThanOrEqual(120);
	expect(before?.height ?? 0).toBeGreaterThan(before?.width ?? 0);

	await tile.click();
	await tool.getByRole("button", { name: "Rotate right" }).click();
	await expect
		.poll(async () => {
			const box = await tile.locator("canvas").boundingBox();
			return (box?.width ?? 0) > (box?.height ?? 0);
		})
		.toBe(true);

	const slider = tool.getByRole("slider", { name: "Thumbnail size" });
	await slider.focus();
	await slider.press("End");
	await expect
		.poll(async () => (await tile.locator("canvas").boundingBox())?.width ?? 0)
		.toBeGreaterThan(before?.width ?? 0);
});
