import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const object = (tool: FrameLocator, name: string) =>
	tool.getByRole("region", { name: "Slide editor" }).getByRole("group", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const points = (tool: FrameLocator) => object(tool, "Content Placeholder 2").locator("p");

/** Opens deck.pptx on its slide named `slide`. */
async function openDeck(page: Page, tool: FrameLocator, slide: string): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: slide, exact: true }).click();
}

test("aligns the paragraph with the cursor, then every one of the object", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool, "Agenda");
	await expect(button(tool, "Centre")).toBeDisabled();
	await points(tool).getByText("Plans").click();
	await expect(button(tool, "Align Left")).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("ControlOrMeta+e");
	await expect(button(tool, "Centre")).toHaveAttribute("aria-pressed", "true");
	await expect(points(tool).nth(0)).toHaveCSS("text-align", "left");
	await expect(points(tool).nth(1)).toHaveCSS("text-align", "center");
	await page.keyboard.press("Escape");
	await expect(button(tool, "Centre")).toHaveAttribute("aria-pressed", "false");
	await page.keyboard.press("ControlOrMeta+j");
	for (const at of [0, 1, 2]) await expect(points(tool).nth(at)).toHaveCSS("text-align", "justify");
	await button(tool, "Align Right").click();
	await expect(points(tool).nth(2)).toHaveCSS("text-align", "right");
});

test("sets the direction, place and line spacing from the Format menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool, "Agenda");
	await button(tool, "Format").click();
	for (const name of ["Paragraph", "Alignment", "Align Text", "Line Spacing"]) {
		await expect(item(tool, name)).toBeDisabled();
	}
	await page.keyboard.press("Escape");
	await points(tool).getByText("Plans").click();
	await page.keyboard.press("Escape");

	await button(tool, "Format").click();
	await item(tool, "Alignment").click();
	await expect(choice(tool, "Left-to-Right")).toBeChecked();
	await choice(tool, "Right-to-Left").click();
	await expect(points(tool).first()).toHaveCSS("direction", "rtl");
	await expect(points(tool).first()).toHaveCSS("text-align", "right");

	await button(tool, "Format").click();
	await item(tool, "Line Spacing").click();
	await choice(tool, "2.0").click();
	await button(tool, "Format").click();
	await item(tool, "Line Spacing").click();
	await expect(choice(tool, "2.0")).toBeChecked();
	await page.keyboard.press("Escape");

	const top = async () => (await points(tool).first().boundingBox())?.y ?? 0;
	const before = await top();
	await item(tool, "Align Text").click();
	await choice(tool, "Bottom").click();
	await expect.poll(top).toBeGreaterThan(before);
});

test("applies the Paragraph dialog and goes on editing", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool, "Agenda");
	await points(tool).getByText("Plans").click();
	await button(tool, "Format").click();
	await item(tool, "Paragraph").click();
	const dialog = tool.getByRole("dialog", { name: "Paragraph" });
	const number = (name: string) => dialog.getByRole("spinbutton", { name, exact: true });
	const list = (name: string) => dialog.getByRole("combobox", { name, exact: true });
	await expect(list("Alignment")).toBeFocused();
	await expect(list("Line Spacing")).toHaveValue("Multiple");
	await expect(number("At")).toHaveValue("0.9");
	await list("Line Spacing").selectOption("Double");
	await expect(number("At")).toBeDisabled();
	await list("Alignment").selectOption("Centred");
	await list("Special").selectOption("(none)");
	await expect(number("By")).toBeDisabled();
	await list("Line Spacing").selectOption("Exactly");
	await number("At").fill("30");
	await number("Before").fill("2000");
	await dialog.getByRole("button", { name: "OK", exact: true }).click();
	await expect(dialog.getByRole("alert")).toHaveText("Before must be from 0 to 1584 pt.");
	await expect(points(tool).nth(1)).toHaveCSS("text-align", "left");
	await number("Before").fill("12.5");
	await expect(number("Before")).toHaveValue("12.5");
	await page.keyboard.press("Enter");
	await expect(dialog).toBeHidden();
	await expect(points(tool).nth(1)).toHaveCSS("text-align", "center");
	await expect(points(tool).nth(1)).toHaveCSS("line-height", "30px");
	await expect(points(tool).nth(1)).toHaveCSS("margin-top", "12.5px");
	await expect(points(tool).nth(0)).toHaveCSS("text-align", "left");
	await page.keyboard.press("End");
	await page.keyboard.type("!");
	await expect(points(tool).nth(1)).toHaveText("Plans!");

	await points(tool).nth(1).click({ button: "right" });
	await item(tool, "Paragraph").click();
	await expect(list("Alignment")).toHaveValue("Centred");
	await expect(number("At")).toHaveValue("30");
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(points(tool).nth(1)).toHaveCSS("text-align", "center");
});
