import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const dialog = (tool: FrameLocator) =>
	tool.getByRole("dialog", { name: "Properties", exact: true });

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(tool.getByRole("option", { name: "Numbers", exact: true })).toBeVisible();
}

async function openProperties(tool: FrameLocator): Promise<void> {
	await button(tool, "File").click();
	await item(tool, "Properties").click();
	await expect(dialog(tool)).toBeVisible();
}

test("sets the properties of a presentation and shows its counts", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await openProperties(tool);
	const field = (name: string) => dialog(tool).getByRole("textbox", { name, exact: true });
	await expect(field("Title")).toBeFocused();
	await expect(dialog(tool).getByRole("status", { name: "Statistics" })).toContainText(
		"3 slides, 0 hidden slides, 1 slide with notes",
	);
	await expect(dialog(tool).getByRole("status", { name: "Statistics" })).toContainText("KB");
	await field("Title").fill("Review");
	await field("Comments").fill("One");
	await field("Comments").press("Enter");
	await field("Comments").pressSequentially("Two");
	await expectAccessible(page);
	await field("Tags").fill("q4; finance");
	await field("Tags").press("Enter");
	await expect(dialog(tool)).toBeHidden();
	await openProperties(tool);
	await expect(field("Title")).toHaveValue("Review");
	await expect(field("Tags")).toHaveValue("q4; finance");
	await expect(field("Comments")).toHaveValue("One\nTwo");
	await field("Title").fill("Other");
	await button(tool, "Cancel").click();
	await openProperties(tool);
	await expect(field("Title")).toHaveValue("Review");
});
