import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Tabs", exact: true });
const button = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("button", { name, exact: true });
const box = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("spinbutton", { name, exact: true });
const option = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("option", { name, exact: true });
const choice = (tool: FrameLocator, group: string, name: string) =>
	dialog(tool)
		.getByRole("group", { name: group, exact: true })
		.getByRole("radio", { name, exact: true });
const marker = (tool: FrameLocator, name: string) =>
	tool.getByRole("slider", { name, exact: true });

/** How far apart two texts start, in points at full size. */
async function between(tool: FrameLocator, one: string, other: string): Promise<number> {
	const leftOf = async (text: string) =>
		(await pages(tool).getByText(text, { exact: true }).boundingBox())?.x ?? 0;
	return ((await leftOf(other)) - (await leftOf(one))) * 0.75;
}

async function typeText(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	await page.keyboard.press("Tab");
	await page.keyboard.type("12.5");
	await expect(pages(tool)).toContainText("12.5");
}

async function openDialog(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Format", exact: true }).click();
	await item(tool, "Tabs").click();
	await expect(dialog(tool)).toBeVisible();
}

test("sets and clears tab stops in the Tabs dialog", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeText(page, tool);
	await openDialog(tool);
	await expect(box(tool, "Default tab stops")).toHaveValue("1.27");
	await expect(choice(tool, "Alignment", "Left")).toBeChecked();
	await expect(choice(tool, "Leader", "None")).toBeChecked();
	await expect(button(tool, "Set")).toBeDisabled();
	await expect(button(tool, "Clear All")).toBeDisabled();

	await box(tool, "Tab stop position").fill("8");
	await choice(tool, "Alignment", "Right").check();
	await choice(tool, "Leader", "Hyphens").check();
	await button(tool, "Set").click();
	await box(tool, "Tab stop position").fill("5");
	await choice(tool, "Alignment", "Left").check();
	await button(tool, "Set").click();
	await expect(dialog(tool).getByRole("option")).toHaveText([
		"5.00 cm, Left, Hyphens",
		"8.00 cm, Right, Hyphens",
	]);
	await option(tool, "8.00 cm, Right, Hyphens").click();
	await expect(box(tool, "Tab stop position")).toHaveValue("8");
	await expect(choice(tool, "Alignment", "Right")).toBeChecked();
	await expectAccessible(page);
	await button(tool, "Clear").click();
	await expect(dialog(tool).getByRole("option")).toHaveCount(1);
	await button(tool, "OK").click();
	await expect(dialog(tool)).toBeHidden();
	await expect.poll(() => between(tool, "Plan", "12.5")).toBeCloseTo((5 * 72) / 2.54, 0);

	await openDialog(tool);
	await expect(box(tool, "Tab stop position")).toHaveValue("");
	await button(tool, "Clear All").click();
	await box(tool, "Tab stop position").fill("70");
	await page.keyboard.press("Enter");
	await expect(dialog(tool).getByRole("alert")).toHaveText(
		"Tab stop position must be between -1584 and 1584 pt.",
	);
	await page.keyboard.press("Escape");
	await expect(dialog(tool)).toBeHidden();
	await expect.poll(() => between(tool, "Plan", "12.5")).toBeCloseTo((5 * 72) / 2.54, 0);
});

test("sets, moves and clears tab stops on the ruler", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeText(page, tool);
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitemcheckbox", { name: "Ruler", exact: true }).click();
	const kind = tool.getByRole("button", { name: "Tab Alignment", exact: true });
	for (const next of ["Centre", "Right", "Decimal"]) {
		await kind.click();
		await expect(kind).toHaveAccessibleDescription(`Tab Alignment: ${next}`);
	}
	const start = await marker(tool, "Left Indent").boundingBox();
	if (start === null) throw new Error("The ruler is not drawn");
	const zero = start.x + start.width / 2;
	const middle = start.y - 4;
	const centimetre = 96 / 2.54;
	await page.mouse.click(zero + 6 * centimetre, middle);
	await expect(marker(tool, "Decimal Tab at 6.00 cm")).toBeVisible();

	await page.mouse.move(zero + 6 * centimetre, middle);
	await page.mouse.down();
	await page.mouse.move(zero + 7 * centimetre, middle, { steps: 4 });
	await page.mouse.up();
	await expect(marker(tool, "Decimal Tab at 7.00 cm")).toBeVisible();
	await marker(tool, "Decimal Tab at 7.00 cm").press("ArrowRight");
	await marker(tool, "Decimal Tab at 7.25 cm").dblclick();
	await expect(option(tool, "7.25 cm, Decimal, None")).toHaveAttribute("aria-selected", "true");
	await expect(box(tool, "Tab stop position")).toHaveValue("7.25");
	await page.keyboard.press("Escape");

	await page.mouse.move(zero + 7.25 * centimetre, middle);
	await page.mouse.down();
	await page.mouse.move(zero + 7.25 * centimetre, middle + 120, { steps: 4 });
	await page.mouse.up();
	await expect(tool.getByRole("slider", { name: /Decimal Tab/ })).toHaveCount(0);
});

test("goes on from the Paragraph dialog to the Tabs dialog", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeText(page, tool);
	await tool.getByRole("button", { name: "Format", exact: true }).click();
	await item(tool, "Paragraph").click();
	const paragraph = tool.getByRole("dialog", { name: "Paragraph", exact: true });
	await paragraph.getByRole("button", { name: "Tabs", exact: true }).click();
	await expect(paragraph).toBeHidden();
	await expect(dialog(tool)).toBeVisible();
});
