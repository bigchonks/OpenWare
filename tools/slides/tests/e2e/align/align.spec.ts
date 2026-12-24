import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const object = (tool: FrameLocator, name: string) =>
	tool.getByRole("region", { name: "Slide editor" }).getByRole("group", { name, exact: true });

/** Opens deck.pptx on its third slide, which holds Box and Circle. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
}

async function openAlign(tool: FrameLocator): Promise<void> {
	await button(tool, "Arrange").click();
	await item(tool, "Align").click();
}

async function edgeOf(tool: FrameLocator, name: string, edge: "x" | "y"): Promise<number> {
	const bounds = await object(tool, name).boundingBox();
	if (bounds === null) throw new Error(`${name} is not shown`);
	return bounds[edge];
}

/** Checks that an edge of Circle lies on the same one of Box. */
async function expectInLine(tool: FrameLocator, edge: "x" | "y"): Promise<void> {
	await expect
		.poll(async () => (await edgeOf(tool, "Circle", edge)) - (await edgeOf(tool, "Box", edge)))
		.toBeCloseTo(0, 0);
}

test("lines objects up from the Arrange menu", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await button(tool, "Arrange").click();
	await expect(item(tool, "Align")).toBeDisabled();
	await page.keyboard.press("Escape");

	await object(tool, "Box").click({ position: { x: 8, y: 8 } });
	await openAlign(tool);
	await expect(choice(tool, "Align to Slide")).toBeChecked();
	await expect(choice(tool, "Align Selected Objects")).toBeDisabled();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");

	await object(tool, "Circle").click({ modifiers: ["Shift"] });
	const top = await edgeOf(tool, "Box", "y");
	await openAlign(tool);
	await choice(tool, "Align Selected Objects").click();
	await openAlign(tool);
	await expect(choice(tool, "Align Selected Objects")).toBeChecked();
	await expect(item(tool, "Distribute Horizontally")).toBeDisabled();
	await expect(item(tool, "Distribute Vertically")).toBeDisabled();
	await item(tool, "Align Top").click();
	await expectInLine(tool, "y");
	expect(await edgeOf(tool, "Box", "y")).toBeCloseTo(top, 0);

	await openAlign(tool);
	await choice(tool, "Align to Slide").click();
	await openAlign(tool);
	await item(tool, "Align Left").click();
	await expectInLine(tool, "x");
});
