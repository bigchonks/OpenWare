import { expect, fixtureFile, test } from "@openware/e2e";

test("page actions are square icon buttons with tooltips", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open PDF" }).click();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await tool.getByRole("option", { name: "alpha.pdf page 1" }).click();

	const rotate = tool.getByRole("button", { name: "Rotate right", exact: true });
	await expect(rotate.locator("svg")).toBeVisible();
	await expect(rotate).toHaveText("");
	await rotate.hover();
	await expect(tool.getByRole("tooltip").filter({ hasText: "Rotate right" })).toBeVisible();

	await rotate.click();
	await page.mouse.move(0, 0);
	await tool.getByRole("button", { name: "Undo", exact: true }).focus();
	await expect(tool.getByRole("tooltip").filter({ hasText: "Undo (Ctrl+Z)" })).toBeVisible();
});
