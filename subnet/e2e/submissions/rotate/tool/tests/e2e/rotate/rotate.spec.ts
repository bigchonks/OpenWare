import { expect, fixtureFile, test } from "@openware/e2e";

test("rotates the selected page", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open PDF", exact: true }).click();
	await (await chooser).setFiles([fixtureFile("pdf-toolkit", "beta.pdf")]);

	const right = tool.getByRole("button", { name: "Rotate right", exact: true });
	await expect(right).toBeDisabled();
	const first = tool.getByRole("option", { name: "beta.pdf page 1", exact: true });
	const sheet = first.locator(".page-tile__sheet");
	const before = await sheet.boundingBox();
	await first.click();
	await right.click();
	const after = await sheet.boundingBox();
	expect(
		before !== null && after !== null && after.width > after.height && before.height > before.width,
	).toBe(true);
});
