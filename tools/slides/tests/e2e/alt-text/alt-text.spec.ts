import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const object = (tool: FrameLocator, name: string) =>
	tool.getByRole("region", { name: "Slide editor" }).getByRole("group", { name, exact: true });
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Alt Text", exact: true });
const box = (tool: FrameLocator) => pane(tool).getByRole("textbox", { name: "Alt Text" });
const decorative = (tool: FrameLocator) =>
	pane(tool).getByRole("checkbox", { name: "Mark as decorative" });

/** Where a click on Circle selects it: its left edge, as one inside starts its text. */
const EDGE = { position: { x: 3, y: 40 } };

/** Opens deck.pptx on its third slide, which holds Title 1, Box and Circle, with Circle selected by a click at `place`. */
async function openCircle(page: Page, tool: FrameLocator, place = {}): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await object(tool, "Circle").click(place);
}

async function openPane(tool: FrameLocator): Promise<void> {
	await button(tool, "Review").click();
	await tool.getByRole("menuitemcheckbox", { name: "Alt Text", exact: true }).click();
}

test("describes the selected object as it is typed", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openCircle(page, tool);
	await openPane(tool);
	await expect(box(tool)).toBeFocused();
	await expectAccessible(page);
	await page.keyboard.type("Orange circles");
	await page.keyboard.press("Backspace");
	await expect(box(tool)).toHaveValue("Orange circle");
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.press("Delete");
	await expect(box(tool)).toHaveValue("");
	await expect(object(tool, "Circle")).toBeVisible();
	await page.keyboard.type("A circle");

	await object(tool, "Box").click();
	await expect(box(tool)).toHaveValue("");
	await object(tool, "Circle").click();
	await expect(box(tool)).toHaveValue("A circle");
});

test("marks an object as decorative, which keeps its text", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openCircle(page, tool);
	await openPane(tool);
	await page.keyboard.type("Circle");
	await decorative(tool).check();
	await expect(box(tool)).toBeDisabled();
	await expect(box(tool)).toHaveValue("Circle");
	await expectAccessible(page);
	await decorative(tool).uncheck();
	await expect(box(tool)).toBeEnabled();
});

test("waits until one object is selected", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openCircle(page, tool);
	await openPane(tool);
	await object(tool, "Box").click({ modifiers: ["Shift"] });
	await expect(pane(tool)).toContainText("Select one object to describe it");
	await expect(box(tool)).toBeDisabled();
	await expect(decorative(tool)).toBeDisabled();
	await expectAccessible(page);
});

test("opens from an object's menu and closes from the Review menu", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openCircle(page, tool, EDGE);
	await object(tool, "Circle").click({ button: "right", ...EDGE });
	const items = tool.getByRole("menu").getByRole("menuitem");
	await expect(items.last()).toHaveText("New Comment");
	await tool.getByRole("menuitem", { name: "Alt Text", exact: true }).click();
	await expect(pane(tool)).toBeVisible();
	await openPane(tool);
	await expect(pane(tool)).toHaveCount(0);
});

test("describes an object in the Format Shape pane too", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openCircle(page, tool, EDGE);
	await object(tool, "Circle").click({ button: "right", ...EDGE });
	await tool.getByRole("menuitem", { name: "Size and Position" }).click();
	const format = tool.getByRole("region", { name: "Format Shape", exact: true });
	await format.getByRole("button", { name: "Alt Text", exact: true }).click();
	await format.getByRole("textbox", { name: "Alt Text" }).fill("Orange circle");
	await expectAccessible(page);
	await openPane(tool);
	await expect(box(tool)).toHaveValue("Orange circle");
});
