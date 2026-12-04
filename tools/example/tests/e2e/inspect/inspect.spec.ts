import { expect, test, testFile } from "@openware/e2e";

test("inspects a file, saves a report and keeps history across reloads", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("example");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open files" }).click();
	await (await chooser).setFiles(testFile("wiki.txt", "Wikipedia", "text/plain"));

	await expect(tool.getByRole("cell", { name: "11e60398" })).toBeVisible();
	await expect(page.getByRole("status").filter({ hasText: "Inspected 1 file" })).toBeVisible();

	const download = page.waitForEvent("download");
	await tool.getByRole("button", { name: "Save report" }).click();
	expect((await download).suggestedFilename()).toBe("checksums.txt");

	await page.reload();
	const reloaded = page.frameLocator('iframe[data-tool="example"]');
	await expect(reloaded.getByRole("cell", { name: "wiki.txt" })).toBeVisible();
});

test("clears history only after the user confirms in the shell", async ({ page, openTool }) => {
	const tool = await openTool("example");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Open files" }).click();
	await (await chooser).setFiles(testFile("a.bin", [0, 0, 0, 0]));
	await expect(tool.getByRole("cell", { name: "a.bin" })).toBeVisible();

	await tool.getByRole("button", { name: "Clear" }).click();
	const dialog = page.getByRole("dialog", { name: "Clear history?" });
	await expect(dialog).toContainText("Request from Example");
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect(tool.getByRole("cell", { name: "a.bin" })).toBeVisible();

	await tool.getByRole("button", { name: "Clear" }).click();
	await page.getByRole("dialog").getByRole("button", { name: "Clear" }).click();
	await expect(tool.getByText("No files inspected yet.")).toBeVisible();
});
