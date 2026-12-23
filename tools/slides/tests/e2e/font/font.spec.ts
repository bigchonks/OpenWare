import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const box = (tool: FrameLocator, name: string) => tool.getByRole("combobox", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

/** Opens deck.pptx on its slide named `slide`. */
async function openDeck(page: Page, tool: FrameLocator, slide: string): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: slide, exact: true }).click();
}

/** Selects Box as an object, by its corner, where it has no text. */
async function selectBox(tool: FrameLocator): Promise<void> {
	await object(tool, "Box").click({ position: { x: 5, y: 5 } });
}

/** The text of Box as it is drawn. */
const boxText = (tool: FrameLocator) => object(tool, "Box").locator("p span").first();

/** Opens the menu of Font Colour's arrow. */
async function openColours(tool: FrameLocator): Promise<void> {
	await button(tool, "Choose Font Colour").click();
	await expect(tool.getByRole("menu", { name: "Choose Font Colour" })).toBeVisible();
}

test("formats the selected text with keys and goes on editing it", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool, "Quarterly review");
	await object(tool, "Title 1").locator("p").click();
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.press("ControlOrMeta+b");
	await expect(button(tool, "Bold")).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("ControlOrMeta+i");
	await page.keyboard.press("ControlOrMeta+u");
	await page.keyboard.press("ControlOrMeta+b");
	await expect(button(tool, "Bold")).toHaveAttribute("aria-pressed", "false");
	await expect(button(tool, "Italic")).toHaveAttribute("aria-pressed", "true");
	await expect(button(tool, "Underline")).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("ControlOrMeta+Shift+Period");
	await expect(box(tool, "Font Size")).toHaveValue("66");
	await page.keyboard.press("ControlOrMeta+Shift+Comma");
	await page.keyboard.press("ControlOrMeta+Shift+Comma");
	await expect(box(tool, "Font Size")).toHaveValue("54");
	await button(tool, "Strikethrough").click();
	await page.keyboard.type("Done");
	await expect(object(tool, "Title 1")).toHaveText("Done");
	await expect(button(tool, "Strikethrough")).toHaveAttribute("aria-pressed", "true");
});

test("gives what is typed next the formatting set at the text cursor", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool, "Quarterly review");
	await object(tool, "Title 1").locator("p").click();
	await page.keyboard.press("End");
	await page.keyboard.press("ControlOrMeta+b");
	await page.keyboard.type(" now");
	const runs = object(tool, "Title 1").locator("p span");
	await expect(runs).toHaveText(["Quarterly review", " now"]);
	await expect(runs.last()).toHaveCSS("font-weight", "700");
});

test("sets the font and size of an object's text in the boxes", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool, "Numbers");
	await expect(box(tool, "Font")).toBeDisabled();
	await expect(button(tool, "Bold")).toBeDisabled();
	await selectBox(tool);
	await expect(box(tool, "Font Size")).toHaveValue("18");
	await box(tool, "Font").press("ArrowDown");
	const list = tool.getByRole("listbox", { name: "Font", exact: true });
	await expect(list.getByRole("option").first()).toHaveText("Inter (Headings)");
	await list.getByRole("option", { name: "Liberation Serif", exact: true }).click();
	await expect(box(tool, "Font")).toHaveValue("Liberation Serif");
	await expect(list).toBeHidden();

	await box(tool, "Font Size").click();
	await page.keyboard.type("32");
	await page.keyboard.press("Enter");
	await expect(box(tool, "Font Size")).toHaveValue("32");
	await expect(boxText(tool)).toHaveCSS("font-size", "32px");
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.type("5000");
	await page.keyboard.press("Enter");
	await expect(tool.getByRole("alert")).toHaveText("The number must be between 1 and 4000.");
	await expect(box(tool, "Font Size")).toHaveValue("32");
	await page.keyboard.type("7");
	await page.keyboard.press("Escape");
	await expect(box(tool, "Font Size")).toHaveValue("32");
});

test("colours text from the menus with the keys and the pointer", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool, "Numbers");
	await selectBox(tool);
	await button(tool, "Font Colour").click();
	await expect(boxText(tool)).toHaveCSS("color", "rgb(255, 0, 0)");

	await button(tool, "Format").click();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("ArrowRight");
	await expect(item(tool, "Automatic")).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(item(tool, "Text 1")).toBeFocused();
	for (let step = 0; step < 5; step++) await page.keyboard.press("ArrowRight");
	await expect(item(tool, "Accent 2")).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(item(tool, "Accent 2, Lighter 80%")).toBeFocused();
	for (let step = 0; step < 5; step++) await page.keyboard.press("ArrowDown");
	await expect(item(tool, "Dark Red")).toBeFocused();
	await item(tool, "Accent 2").click();
	await expect(boxText(tool)).toHaveCSS("color", "rgb(234, 88, 12)");

	await button(tool, "Format").click();
	await item(tool, "Text").click();
	await tool.getByRole("menuitemcheckbox", { name: "Bold", exact: true }).click();
	await expect(boxText(tool)).toHaveCSS("font-weight", "700");
});

test("takes any colour in the Colours dialog", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool, "Numbers");
	await selectBox(tool);
	await openColours(tool);
	await item(tool, "More Colours").click();
	const dialog = tool.getByRole("dialog", { name: "Colours" });
	await dialog.getByRole("button", { name: "#FF0000", exact: true }).click();
	await dialog.getByRole("tab", { name: "Standard" }).press("ArrowRight");
	await expect(dialog.getByRole("tab", { name: "Custom" })).toBeFocused();
	const hex = dialog.getByRole("textbox", { name: "Hex" });
	await expect(hex).toHaveValue("#FF0000");
	await hex.fill("green");
	await dialog.getByRole("button", { name: "OK", exact: true }).click();
	await expect(dialog.getByRole("alert")).toBeVisible();
	await hex.fill("#00ff00");
	await expect(dialog.getByRole("spinbutton", { name: "Green" })).toHaveValue("255");
	await dialog.getByRole("combobox", { name: "Colour model" }).selectOption("HSL");
	await expect(dialog.getByRole("spinbutton", { name: "Hue" })).toHaveValue("85");
	await dialog.getByRole("spinbutton", { name: "Transparency" }).fill("50");
	await expect(dialog.getByRole("slider", { name: "Transparency" })).toHaveValue("50");
	await dialog.getByRole("button", { name: "OK", exact: true }).click();
	await expect(dialog).toBeHidden();
	await expect(boxText(tool)).toHaveCSS("color", /^rgba\(0, 255, 0, 0\.5/);
	await openColours(tool);
	await expect(
		tool.getByRole("group", { name: "Recent Colours" }).getByRole("menuitem"),
	).toHaveCount(1);
});

test("picks a colour from the slide with the eyedropper", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool, "Numbers");
	const circle = await object(tool, "Circle").boundingBox();
	if (circle === null) throw new Error("Circle is not drawn");
	const middle = [circle.x + circle.width / 2, circle.y + circle.height / 2] as const;
	await selectBox(tool);
	const before = await boxText(tool).evaluate((element) => getComputedStyle(element).color);

	await openColours(tool);
	await item(tool, "Eyedropper").click();
	await page.mouse.move(...middle);
	await expect(editor(tool).getByText("#EA580C")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(editor(tool).getByText("#EA580C")).toBeHidden();
	await expect(boxText(tool)).toHaveCSS("color", before);

	await openColours(tool);
	await item(tool, "Eyedropper").click();
	await page.mouse.click(...middle);
	await expect(boxText(tool)).toHaveCSS("color", "rgb(234, 88, 12)");
	await expect(box(tool, "Font Size")).toHaveValue("18");
});
