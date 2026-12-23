import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const points = (tool: FrameLocator) =>
	tool
		.getByRole("region", { name: "Slide editor" })
		.getByRole("group", { name: "Content Placeholder 2", exact: true })
		.locator("p");
const label = (tool: FrameLocator, at: number) => points(tool).nth(at).locator("[data-label]");
const dialog = (tool: FrameLocator) =>
	tool.getByRole("dialog", { name: "Bullets and Numbering", exact: true });

/** Opens deck.pptx on its slide Agenda and puts the text cursor in Plans. */
async function editPlans(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Agenda", exact: true }).click();
	await points(tool).getByText("Plans").click();
	await expect(tool.getByRole("textbox", { name: "Content Placeholder 2" })).toBeFocused();
}

/** Chooses Format > Bullets and Numbering. */
async function openDialog(tool: FrameLocator): Promise<void> {
	await button(tool, "Format").click();
	await item(tool, "Bullets and Numbering").click();
	await expect(dialog(tool)).toBeVisible();
}

test("gives lists from the toolbar and the Format menu", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await editPlans(page, tool);
	await expect(button(tool, "Bullets")).toHaveAttribute("aria-pressed", "true");
	await button(tool, "Bullets").click();
	await expect(button(tool, "Bullets")).toHaveAttribute("aria-pressed", "false");
	await expect(label(tool, 1)).toHaveCount(0);
	await expect(label(tool, 0)).toHaveAttribute("data-label", "•");
	await button(tool, "Numbering").click();
	await expect(label(tool, 1)).toHaveAttribute("data-label", "1.");
	await button(tool, "Format").click();
	await item(tool, "Numbering").click();
	await expect(choice(tool, "1. 2. 3.")).toBeChecked();
	await choice(tool, "I. II. III.").click();
	await expect(label(tool, 1)).toHaveAttribute("data-label", "I.");
	await points(tool).nth(1).click({ button: "right" });
	await item(tool, "Bullets").click();
	await choice(tool, "Star Bullets").click();
	await expect(label(tool, 1)).toHaveAttribute("data-label", "❖");
	await expect(button(tool, "Bullets")).toHaveAttribute("aria-pressed", "true");
});

test("moves paragraphs between levels with the keys", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await editPlans(page, tool);
	const margin = (value: string) => expect(points(tool).nth(1)).toHaveCSS("margin-left", value);
	await expect(button(tool, "Decrease List Level")).toBeDisabled();
	await page.keyboard.press("Alt+Shift+ArrowRight");
	await margin("54px");
	await page.keyboard.press("Alt+Shift+ArrowLeft");
	await margin("18px");
	await page.keyboard.press("Home");
	await page.keyboard.press("Tab");
	await margin("54px");
	await page.keyboard.press("Shift+Tab");
	await margin("18px");
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("Tab");
	await expect.poll(() => points(tool).nth(1).textContent()).toBe("P\tlans");
	await page.keyboard.press("Shift+Tab");
	await margin("18px");
	await button(tool, "Increase List Level").click();
	await margin("54px");
});

test("applies the dialog's style, size, colour and start", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await editPlans(page, tool);
	await openDialog(tool);
	const styles = dialog(tool).getByRole("listbox", { name: "Styles" });
	const style = (name: string) => styles.getByRole("option", { name, exact: true });
	const number = (name: string) => dialog(tool).getByRole("spinbutton", { name, exact: true });
	await expect(style("Filled Round Bullets")).toHaveAttribute("aria-selected", "true");
	await expect(style("Filled Round Bullets")).toBeFocused();
	await dialog(tool).getByRole("tab", { name: "Numbered" }).click();
	await style("A. B. C.").click();
	await number("Size").fill("500");
	await button(tool, "OK").click();
	await expect(dialog(tool).getByRole("alert")).toHaveText("Size must be from 25 to 400.");
	await number("Size").fill("50");
	await number("Start at").fill("3");
	await dialog(tool).getByRole("button", { name: "Colour", exact: true }).click();
	await expect(item(tool, "Automatic")).toBeFocused();
	await item(tool, "Accent 2").click();
	await button(tool, "OK").click();
	await expect(dialog(tool)).toBeHidden();
	await expect(tool.getByRole("textbox", { name: "Content Placeholder 2" })).toBeFocused();
	await expect(label(tool, 1)).toHaveAttribute("data-label", "C.");
	await expect(label(tool, 1)).toHaveCSS("font-size", "14px");
	await expect(label(tool, 1)).toHaveCSS("color", "rgb(234, 88, 12)");

	await openDialog(tool);
	await expect(dialog(tool).getByRole("tab", { name: "Numbered" })).toHaveAttribute(
		"aria-selected",
		"true",
	);
	await expect(number("Start at")).toHaveValue("3");
	await button(tool, "Cancel").click();
	await page.keyboard.press("End");
	await page.keyboard.type("?");
	await expect(points(tool).nth(1)).toHaveText("Plans?");
	await page.keyboard.press("Backspace");

	await openDialog(tool);
	await button(tool, "Reset").click();
	await button(tool, "OK").click();
	await expect(label(tool, 1)).toHaveAttribute("data-label", "•");
	await page.keyboard.press("End");
	await page.keyboard.type("!");
	await expect(points(tool).nth(1)).toHaveText("Plans!");
});

test("makes any character or a picture the bullet", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await editPlans(page, tool);
	await openDialog(tool);
	await button(tool, "Customise").click();
	const symbol = tool.getByRole("dialog", { name: "Symbol", exact: true });
	const code = symbol.getByRole("textbox", { name: "Character code" });
	await code.fill("zz");
	await symbol.getByRole("button", { name: "Insert", exact: true }).click();
	await expect(symbol.getByRole("alert")).toBeVisible();
	await code.fill("2605");
	await expect(symbol.getByRole("option", { name: "★, 2605" })).toHaveAttribute(
		"aria-selected",
		"true",
	);
	await symbol.getByRole("button", { name: "Insert", exact: true }).click();
	await expect(symbol).toBeHidden();
	await button(tool, "OK").click();
	await expect(label(tool, 1)).toHaveAttribute("data-label", "★");

	await openDialog(tool);
	const choose = async (file: string) => {
		const chooser = page.waitForEvent("filechooser");
		await dialog(tool).getByRole("button", { name: "Picture", exact: true }).click();
		await (await chooser).setFiles(fixtureFile("slides", file));
	};
	await choose("photo.png");
	await expect(dialog(tool)).toBeHidden();
	await expect(label(tool, 1)).toHaveCSS("background-image", /^url\("blob:/);
});

test("selects the object whose bullet is clicked", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await editPlans(page, tool);
	await page.keyboard.press("Escape");
	const edited = tool.getByRole("region", { name: "Slide editor" }).locator("[contenteditable]");
	await expect(edited).toHaveCount(0);
	await page.keyboard.press("Escape");
	await expect(button(tool, "Bullets")).toBeDisabled();
	await label(tool, 0).click();
	await expect(button(tool, "Bullets")).toBeEnabled();
});
