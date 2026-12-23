import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const slides = (tool: FrameLocator) => tool.getByRole("listbox", { name: "Slides" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });
const frames = (tool: FrameLocator) => editor(tool).locator(".object-frames__place--selected");
const text = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("textbox", { name, exact: true });

/** Opens deck.pptx with slide 3, which holds Title 1, Box and Circle, current. */
async function openNumbers(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await slides(tool).getByRole("option", { name: "Numbers", exact: true }).click();
	await expect(object(tool, "Box")).toBeVisible();
}

async function box(locator: Locator) {
	const bounds = await locator.boundingBox();
	if (bounds === null) throw new Error("The element is not shown");
	return bounds;
}

test("selects objects by clicks, keys and dragging", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	const corner = { position: { x: 8, y: 8 } };
	await object(tool, "Box").click(corner);
	await expect(frames(tool)).toHaveCount(1);
	await object(tool, "Title 1").click({ modifiers: ["Shift"] });
	await expect(frames(tool)).toHaveCount(2);
	await page.keyboard.press("Escape");
	await expect(frames(tool)).toHaveCount(0);
	await page.keyboard.press("Tab");
	await expect(frames(tool)).toHaveCount(1);
	await page.keyboard.press("ControlOrMeta+a");
	await expect(frames(tool)).toHaveCount(3);

	const bounds = await box(object(tool, "Box"));
	await page.mouse.move(bounds.x + bounds.width + 8, bounds.y + bounds.height + 8);
	await page.mouse.down();
	await page.mouse.move(bounds.x - 8, bounds.y - 4, { steps: 4 });
	await page.mouse.up();
	await expect(frames(tool)).toHaveCount(1);
	const frame = await box(frames(tool));
	expect(Math.abs(frame.x - bounds.x)).toBeLessThan(2);
	expect(Math.abs(frame.width - bounds.width)).toBeLessThan(3);
});

test("edits text where it is clicked, with the browser's own cursor", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await object(tool, "Box").getByText("Box").click();
	await expect(text(tool, "Box")).toBeFocused();
	await page.keyboard.press("End");
	await page.keyboard.type(" one");
	await page.keyboard.press("Enter");
	await page.keyboard.type("twos");
	await page.keyboard.press("Backspace");
	await expect(object(tool, "Box").locator("p")).toHaveText(["Box one", "two"]);
	await page.keyboard.press("Shift+Home");
	await page.keyboard.type("2");
	await expect(object(tool, "Box").locator("p")).toHaveText(["Box one", "2"]);
	await page.keyboard.press("Backspace");
	await page.keyboard.press("Backspace");
	await page.keyboard.type("!");
	await expect(object(tool, "Box").locator("p")).toHaveText(["Box one!"]);

	await page.keyboard.press("Escape");
	await expect(text(tool, "Box")).toHaveCount(0);
	await expect(frames(tool)).toHaveCount(1);
	await expect(editor(tool)).toBeFocused();
	await page.keyboard.press("F2");
	await page.keyboard.type("?");
	await expect(object(tool, "Box").locator("p")).toHaveText(["Box one!?"]);
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.type("Cube");
	await expect(object(tool, "Box").locator("p")).toHaveText(["Cube"]);
});

test("types a title in place of its prompt", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await object(tool, "Title 1").click();
	await page.keyboard.type("Launch plan");
	await expect(slides(tool).getByRole("option", { name: "Launch plan" })).toBeVisible();
	await page.keyboard.press("Shift+Enter");
	await page.keyboard.type("b");
	await expect(text(tool, "Title 1")).toHaveText("Launch plan\nb");
});

test("selects every slide from the thumbnail pane, and moves with the Page keys", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	const selected = slides(tool).getByRole("option", { selected: true });
	await tool.getByRole("button", { name: "Edit", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Select All", exact: true }).click();
	await expect(selected).toHaveCount(3);
	await page.keyboard.press("PageUp");
	await expect(selected).toHaveCount(1);
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 2 of 3");
	await slides(tool).focus();
	await page.keyboard.press("ControlOrMeta+a");
	await expect(selected).toHaveCount(3);
});
