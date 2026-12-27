import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const thumbnail = (tool: FrameLocator, name: string) =>
	tool.getByRole("listbox", { name: "Slides" }).getByRole("option", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool
		.getByRole("menuitem", { name, exact: true })
		.or(tool.getByRole("menuitemradio", { name, exact: true }));

async function openMenu(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Transitions", exact: true }).click();
}

async function choose(tool: FrameLocator, ...names: string[]): Promise<void> {
	await openMenu(tool);
	for (const name of names) await item(tool, name).click();
}

async function openDeck(page: Page, tool: FrameLocator, name: string): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", name));
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 1 of 3");
}

test("gives slides a transition, previews it and chooses its option", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool, "deck.pptx");
	const stage = tool.locator(".transition-preview");
	await thumbnail(tool, "Agenda").click();
	await openMenu(tool);
	await expect(item(tool, "Preview")).toBeDisabled();
	await expect(item(tool, "Effect Options")).toBeDisabled();
	await expect(item(tool, "Existing")).toBeDisabled();
	await expect(item(tool, "None")).toBeChecked();
	await page.keyboard.press("Escape");
	await choose(tool, "Exciting", "Cube");
	await expect(stage).toBeVisible();
	await expect(stage).toBeHidden();
	await choose(tool, "Effect Options", "From Top");
	await openMenu(tool);
	await item(tool, "Effect Options").click();
	await expect(item(tool, "From Top")).toBeChecked();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await choose(tool, "Preview");
	await expect(stage).toBeVisible();
	await choose(tool, "Apply To All");
	await thumbnail(tool, "Numbers").click();
	await openMenu(tool);
	await item(tool, "Exciting").click();
	await expect(item(tool, "Cube")).toBeChecked();
});

test("plays the transition between two slides of the show", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool, "newsflash.pptx");
	const show = tool.getByRole("region", { name: "Slide Show" });
	await page.keyboard.press("F5");
	await expect(show).toBeFocused();
	await page.keyboard.press("n");
	await expect(show.locator(".transition-stage")).toBeVisible();
	await expect(show.locator(".transition-stage")).toBeHidden();
	await expect(show).toContainText("Agenda");
	await page.keyboard.press("Escape");
	await openMenu(tool);
	await expect(item(tool, "Existing")).toBeChecked();
});
