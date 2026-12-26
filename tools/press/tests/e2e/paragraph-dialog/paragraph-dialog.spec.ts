import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Paragraph", exact: true });
const box = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("spinbutton", { name, exact: true });
const list = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("combobox", { name, exact: true });
const tick = (tool: FrameLocator, name: string) => dialog(tool).getByRole("checkbox", { name });

async function openFrom(tool: FrameLocator, ...submenu: readonly string[]): Promise<void> {
	await tool.getByRole("button", { name: "Format", exact: true }).click();
	for (const name of submenu) await item(tool, name).click();
	await expect(dialog(tool)).toBeVisible();
}

test("formats a paragraph from the Format menu and resets it with the keyboard", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	const left = async () =>
		(await pages(tool).getByText("Plan", { exact: true }).boundingBox())?.x ?? 0;
	const start = await left();
	await openFrom(tool, "Paragraph");
	await expect(box(tool, "After")).toHaveValue("8");
	await expect(box(tool, "At")).toHaveValue("1.16");
	await expect(box(tool, "By")).toBeDisabled();
	await expect(tick(tool, "Collapsed by default")).toBeDisabled();
	await expectAccessible(page);
	await box(tool, "Left").fill("2");
	await list(tool, "Special").selectOption("Hanging");
	await expect(box(tool, "By")).toHaveValue("1.27");
	await list(tool, "Line spacing").selectOption("Double");
	await expect(box(tool, "At")).toHaveValue("");
	await tick(tool, "Mirror indents").check();
	await expect(box(tool, "Inside")).toHaveValue("2");
	await dialog(tool).getByRole("tab", { name: "Line and Page Breaks" }).click();
	await expect(tick(tool, "Widow/Orphan control")).toBeChecked();
	await expect(list(tool, "Tight wrap")).toBeDisabled();
	await tick(tool, "Keep with next").check();
	await expectAccessible(page);
	await dialog(tool).getByRole("button", { name: "OK" }).click();
	await expect(dialog(tool)).toBeHidden();
	await expect.poll(left).toBeGreaterThan(start);
	await openFrom(tool, "Spacing", "Line Spacing Options");
	await expect(list(tool, "Line spacing")).toHaveValue("Double");
	await page.keyboard.press("Escape");
	await expect(dialog(tool)).toBeHidden();
	await pages(tool).focus();
	await page.keyboard.press("ControlOrMeta+q");
	await expect.poll(left).toBeCloseTo(start, 0);
});

test("stays open on a problem, and sets the default for the document", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("One");
	await page.keyboard.press("Enter");
	await page.keyboard.type("Two");
	const top = async () =>
		(await pages(tool).getByText("Two", { exact: true }).boundingBox())?.y ?? 0;
	const start = await top();
	await openFrom(tool, "Indents", "Indent Options");
	await box(tool, "After").fill("2000");
	await page.keyboard.press("Enter");
	await expect(dialog(tool).getByRole("alert")).toHaveText("After must be between 0 and 1584 pt.");
	await box(tool, "After").fill("40");
	await dialog(tool).getByRole("button", { name: "Set As Default" }).click();
	const asking = tool.getByRole("dialog", { name: "Set Default Paragraph" });
	await expect(asking.getByRole("radio", { name: "This document only" })).toBeChecked();
	await expectAccessible(page);
	await asking.getByRole("button", { name: "OK" }).click();
	await expect(asking).toBeHidden();
	await expect(dialog(tool)).toBeHidden();
	await expect.poll(top).toBeGreaterThan(start + 20);
});
