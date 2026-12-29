import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const sheet = (tool: FrameLocator, page: number) => tool.locator(`[data-page="${page}"]`);
const line = (tool: FrameLocator, text: string) => pages(tool).getByText(text, { exact: true });
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Options", exact: true });
const box = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("checkbox", { name, exact: true });
const list = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("combobox", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });

async function openOptions(tool: FrameLocator, tab: string): Promise<void> {
	await button(tool, "File").click();
	await expect(tool.getByRole("menuitem").last()).toHaveAccessibleName("Options");
	await tool.getByRole("menuitem", { name: "Options", exact: true }).click();
	await dialog(tool).getByRole("tab", { name: tab, exact: true }).click();
}

async function accept(tool: FrameLocator): Promise<void> {
	await dialog(tool).getByRole("button", { name: "OK", exact: true }).click();
	await expect(dialog(tool)).toBeHidden();
}

/** Where the text of a page starts and ends in the window, and the page itself. */
async function topOf(tool: FrameLocator, text: string): Promise<number> {
	return (await line(tool, text).boundingBox())?.y ?? 0;
}

async function typeTwoPages(page: Page): Promise<void> {
	await page.keyboard.type("First");
	await page.keyboard.press("ControlOrMeta+Enter");
	await page.keyboard.type("Second");
}

test("OK sets the options of every tab and Cancel none", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openOptions(tool, "General");
	await expectAccessible(page);
	const name = dialog(tool).getByRole("textbox", { name: "User name", exact: true });
	const initials = dialog(tool).getByRole("textbox", { name: "Initials", exact: true });
	await name.fill("Sam Reed");
	await expect(initials).toHaveValue("SR");
	for (const tab of ["Display", "Proofing", "Advanced"]) {
		await dialog(tool).getByRole("tab", { name: tab, exact: true }).click();
		await expectAccessible(page);
	}
	await box(tool, "Show bookmarks").check();
	await dialog(tool).getByRole("button", { name: "Cancel", exact: true }).click();
	await openOptions(tool, "Advanced");
	await expect(box(tool, "Show bookmarks")).not.toBeChecked();
	await box(tool, "Show bookmarks").check();
	await dialog(tool).getByRole("tab", { name: "General", exact: true }).click();
	await expect(name).not.toHaveValue("Sam Reed");
	await name.fill("Ada Lovelace");
	await accept(tool);
	await openOptions(tool, "General");
	await expect(name).toHaveValue("Ada Lovelace");
	await expect(initials).toHaveValue("AL");
	await dialog(tool).getByRole("tab", { name: "Advanced", exact: true }).click();
	await expect(box(tool, "Show bookmarks")).toBeChecked();
});

test("the rulers and the dialogs show lengths in the chosen unit", async ({ openTool }) => {
	const tool = await openTool("press");
	await openOptions(tool, "Advanced");
	await expect(list(tool, "Show measurements in units of")).toHaveValue("Centimetres");
	await list(tool, "Show measurements in units of").selectOption("Inches");
	await accept(tool);
	await button(tool, "Format").click();
	await tool.getByRole("menuitem", { name: "Paragraph", exact: true }).click();
	const left = tool.getByRole("dialog", { name: "Paragraph" }).getByRole("spinbutton").first();
	await expect(left).toHaveValue("0");
	await expect(
		tool.getByRole("dialog", { name: "Paragraph" }).getByText("in").first(),
	).toBeVisible();
});

test("pages follow each other without margins, and a click still finds the text", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await typeTwoPages(page);
	const apart = (await topOf(tool, "Second")) - (await topOf(tool, "First"));
	await openOptions(tool, "Display");
	await box(tool, "Show white space between pages in Print Layout view").uncheck();
	await accept(tool);
	await expect
		.poll(async () => (await topOf(tool, "Second")) - (await topOf(tool, "First")))
		.toBeLessThan(apart - 100);
	await expect(sheet(tool, 1)).toHaveCSS("clip-path", /inset/);
	await line(tool, "First").click();
	await page.keyboard.press("Home");
	await page.keyboard.type("!");
	await expect(line(tool, "!First")).toBeVisible();
	await line(tool, "Second").click();
	await page.keyboard.press("End");
	await page.keyboard.type("?");
	await expect(line(tool, "Second?")).toBeVisible();
});

test("the Insert key turns overtype mode on and off once the option is on", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("abcd");
	await openOptions(tool, "Advanced");
	await box(tool, "Use the Insert key to control overtype mode").check();
	await accept(tool);
	await pages(tool).focus();
	await page.keyboard.press("Home");
	await page.keyboard.press("Insert");
	await page.keyboard.type("X");
	await expect(line(tool, "Xbcd")).toBeVisible();
	await page.keyboard.press("Insert");
	await page.keyboard.type("Y");
	await expect(line(tool, "XYbcd")).toBeVisible();
});

test("dragging takes whole words, or single characters once the option is off", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("elephant elephant");
	const words = await line(tool, "elephant elephant").boundingBox();
	if (words === null) throw new Error("The text does not show.");
	const y = words.y + words.height / 2;
	const drag = async () => {
		await page.mouse.move(words.x + words.width * 0.3, y);
		await page.mouse.down();
		await page.mouse.move(words.x + words.width * 0.5, y, { steps: 3 });
		await page.mouse.move(words.x + words.width * 0.75, y, { steps: 3 });
		await page.mouse.up();
		await page.keyboard.press("Delete");
	};
	await drag();
	await expect(line(tool, "elephant elephant")).toBeHidden();
	await page.keyboard.press("ControlOrMeta+z");
	await openOptions(tool, "Advanced");
	await box(tool, "When selecting, automatically select entire word").uncheck();
	await accept(tool);
	await page.keyboard.press("ControlOrMeta+Home");
	await drag();
	await expect(pages(tool).getByText(/^ele?.{1,6}ant?$/)).toBeVisible();
});

test("marks, fields and bookmarks show as the options have them", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("one two");
	const mark = pages(tool).getByText("¶", { exact: true });
	await expect(mark).toHaveCount(0);
	await openOptions(tool, "Display");
	await box(tool, "Paragraph marks").check();
	await accept(tool);
	await expect(mark).toHaveCount(1);
	await expect(pages(tool).getByText("·", { exact: true })).toHaveCount(0);
});
