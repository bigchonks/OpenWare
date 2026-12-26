import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const show = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide Show" });
const dialog = (tool: FrameLocator, name: string) =>
	tool.getByRole("dialog", { name, exact: true });
const box = (tool: FrameLocator, name: string) => tool.getByRole("textbox", { name, exact: true });
const tab = (tool: FrameLocator, name: string) => tool.getByRole("tab", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(editor(tool)).toContainText("Quarterly review");
}

/** Opens deck.pptx and puts the text cursor in the last word of the first slide's title. */
async function editTitle(page: Page, tool: FrameLocator): Promise<void> {
	await openDeck(page, tool);
	await editor(tool).getByText("Quarterly review").click();
	await page.keyboard.press("Control+End");
	await page.keyboard.press("ArrowLeft");
}

test("links a word to a web page, edits the link and removes it", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await editTitle(page, tool);
	await button(tool, "Insert").click();
	await item(tool, "Link").click();
	const insert = dialog(tool, "Insert Link");
	await expect(box(tool, "Address")).toBeFocused();
	await expect(box(tool, "Text to display")).toHaveValue("review");
	await expect(insert.getByRole("button", { name: "OK" })).toBeDisabled();
	await box(tool, "Address").fill("example.com/a");
	await button(tool, "ScreenTip").click();
	await box(tool, "ScreenTip text").fill("The report");
	await box(tool, "ScreenTip text").press("Enter");
	await expect(insert).toBeVisible();
	await expectAccessible(page);
	await insert.getByRole("button", { name: "OK" }).click();
	await expect(insert).toBeHidden();
	await expect(editor(tool).locator("[data-link]")).toHaveText("review");

	await page.keyboard.press("Control+k");
	const edit = dialog(tool, "Edit Link");
	await expect(box(tool, "Address")).toHaveValue("http://example.com/a");
	await edit.getByRole("button", { name: "Remove Link" }).click();
	await expect(editor(tool)).toContainText("Quarterly review");
	await expect(editor(tool).locator("[data-link]")).toHaveCount(0);
});

test("follows links in the show, and tells the address of one that it cannot open", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await editTitle(page, tool);
	await page.keyboard.press("Control+k");
	await box(tool, "Address").fill("https://example.com");
	await button(tool, "ScreenTip").click();
	await box(tool, "ScreenTip text").fill("The report");
	await box(tool, "ScreenTip text").press("Enter");
	await box(tool, "Address").press("Enter");
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await editor(tool)
		.getByRole("group", { name: "Circle" })
		.click({ position: { x: 20, y: 60 } });
	await page.keyboard.press("Escape");
	await page.keyboard.press("Control+k");
	await expect(box(tool, "Text to display")).toBeDisabled();
	await expect(box(tool, "Text to display")).toHaveValue("Selection in Document");
	await tab(tool, "Place in This Document").click();
	const places = tool.getByRole("listbox", { name: "Select a place in this document" });
	await places.selectOption({ label: "1. Quarterly review" });
	await expectAccessible(page);
	await button(tool, "OK").click();

	await button(tool, "Present").click();
	await show(tool).getByRole("group", { name: "Circle" }).click();
	await expect(show(tool)).toContainText("Quarterly review");
	await show(tool).getByText("review", { exact: true }).hover();
	await expect(tool.getByRole("tooltip", { name: "The report" })).toBeVisible();
	await show(tool).getByText("review", { exact: true }).click();
	await expect(show(tool).getByRole("alert")).toContainText("https://example.com");
	await expect(show(tool)).toContainText("Quarterly review");
	await page.keyboard.press("n");
	await expect(show(tool)).toContainText("Agenda");
	await expect(show(tool).getByRole("alert")).toHaveCount(0);
});

test("offers what a link can do on a right-click, and links to an e-mail address", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await editTitle(page, tool);
	await page.keyboard.press("Control+k");
	await tab(tool, "E-mail Address").click();
	await box(tool, "E-mail address").fill("someone@example.com");
	await box(tool, "Subject").fill("Hello");
	await box(tool, "Subject").press("Enter");
	await editor(tool).locator("[data-link]").click({ button: "right" });
	await expect(item(tool, "Edit Link")).toBeEnabled();
	await expect(item(tool, "Copy Link")).toBeEnabled();
	await item(tool, "Open Link").click();
	await expect(tool.getByRole("alert")).toContainText("mailto:someone@example.com?subject=Hello");
});
