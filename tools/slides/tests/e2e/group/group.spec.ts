import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });
const selectedFrames = (tool: FrameLocator) =>
	editor(tool).locator(".object-frames__place--selected");
const groupFrames = (tool: FrameLocator) => editor(tool).locator(".object-frames__place--around");

/** Beside the text in the middle of Box and Circle. */
const BESIDE_TEXT = { position: { x: 40, y: 12 } };

/** Opens deck.pptx on its third slide with Box and Circle selected. */
async function openShapes(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await object(tool, "Box").click(BESIDE_TEXT);
	await object(tool, "Circle").click({ modifiers: ["Shift"] });
	await expect(selectedFrames(tool)).toHaveCount(2);
}

async function boxOf(locator: Locator) {
	const bounds = await locator.boundingBox();
	if (bounds === null) throw new Error("The element is not shown");
	return bounds;
}

/** Checks that an element encloses another, but for the rounding of pixels. */
async function expectAround(outer: Locator, inner: Locator): Promise<void> {
	const [around, inside] = [await boxOf(outer), await boxOf(inner)];
	expect(inside.x).toBeGreaterThan(around.x - 2);
	expect(inside.y).toBeGreaterThan(around.y - 2);
	expect(inside.x + inside.width).toBeLessThan(around.x + around.width + 2);
	expect(inside.y + inside.height).toBeLessThan(around.y + around.height + 2);
}

test("groups, ungroups and regroups from the Arrange menu and with its shortcuts", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openShapes(page, tool);
	await button(tool, "Arrange").click();
	await expect(item(tool, "Ungroup")).toBeDisabled();
	await expect(item(tool, "Regroup")).toBeDisabled();
	await item(tool, "Group").click();
	const group = object(tool, "Group 2");
	await expect(group.getByRole("group")).toHaveCount(2);
	await expect(selectedFrames(tool)).toHaveCount(1);

	await editor(tool).focus();
	await page.keyboard.press("ControlOrMeta+Shift+G");
	await expect(group).toHaveCount(0);
	await expect(selectedFrames(tool)).toHaveCount(2);
	await button(tool, "Arrange").click();
	await item(tool, "Regroup").click();
	await expect(group).toBeVisible();

	await button(tool, "Arrange").click();
	await item(tool, "Ungroup").click();
	await editor(tool).focus();
	await page.keyboard.press("ControlOrMeta+G");
	await expect(group).toBeVisible();
	await button(tool, "Arrange").click();
	await expect(item(tool, "Group")).toBeDisabled();
	await expect(item(tool, "Regroup")).toBeDisabled();
});

test("selects a group, then the object inside it, with the group's frame around it", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openShapes(page, tool);
	await page.keyboard.press("ControlOrMeta+G");
	await page.keyboard.press("Escape");
	await expect(selectedFrames(tool)).toHaveCount(0);

	// A click on its text selects the group too.
	await object(tool, "Box").getByText("Box").click();
	await expect(selectedFrames(tool)).toHaveCount(1);
	await expect(groupFrames(tool)).toHaveCount(0);
	await object(tool, "Box").getByText("Box").click();
	await expect(groupFrames(tool)).toHaveCount(1);
	await expect(selectedFrames(tool)).toHaveCount(1);
	await expect(editor(tool).getByRole("textbox")).toHaveCount(0);

	await page.keyboard.press("Shift+ArrowUp");
	for (let step = 0; step < 4; step += 1) await page.keyboard.press("ArrowUp");
	await page.keyboard.press("ArrowLeft");
	await expectAround(groupFrames(tool), object(tool, "Box"));
	await expectAround(groupFrames(tool), object(tool, "Circle"));

	await object(tool, "Box").getByText("Box").click();
	await expect(editor(tool).getByRole("textbox", { name: "Box", exact: true })).toBeFocused();
});
