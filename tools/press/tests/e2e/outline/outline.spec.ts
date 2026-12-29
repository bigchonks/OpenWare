import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document", exact: true });
const text = (tool: FrameLocator, name: string) =>
	pages(tool).getByText(name, { exact: true }).first();
const marker = (tool: FrameLocator, heading: string) =>
	tool.getByRole("button", { name: `Expand or collapse ${heading}`, exact: true });
const styleBox = (tool: FrameLocator) => tool.getByRole("combobox", { name: "Style", exact: true });
const menuButton = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });

async function openReport(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	const chooser = page.waitForEvent("filechooser");
	await page.keyboard.press("ControlOrMeta+o");
	await (await chooser).setFiles(fixtureFile("press", "report.docx"));
	await expect(tool.getByText("report.docx", { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
}

async function choose(tool: FrameLocator, menu: string, ...names: string[]): Promise<void> {
	await menuButton(tool, menu).click();
	for (const name of names) {
		const role = name.startsWith("Level") ? "menuitemradio" : "menuitem";
		await tool.getByRole(role, { name }).click();
	}
}

async function topOf(shown: Locator): Promise<number> {
	const box = await shown.boundingBox();
	if (box === null) throw new Error("It is not shown");
	return box.y;
}

test("changes levels from the Outline menu and with Tab", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openReport(page, tool);
	await expect(menuButton(tool, "Outline")).toHaveCount(0);
	await menuButton(tool, "View").click();
	await tool.getByRole("menuitemradio", { name: "Outline" }).click();
	await expect(menuButton(tool, "Outline")).toBeVisible();
	await expectAccessible(page);

	await text(tool, "Background").click();
	await expect(styleBox(tool)).toHaveValue("Heading 2");
	await page.keyboard.press("Tab");
	await expect(styleBox(tool)).toHaveValue("Heading 3");
	await page.keyboard.press("Shift+Tab");
	await expect(styleBox(tool)).toHaveValue("Heading 2");
	await page.keyboard.press("Alt+Shift+ArrowLeft");
	await expect(styleBox(tool)).toHaveValue("Heading 1");
	await choose(tool, "Outline", "Outline Level", "Level 4");
	await expect(styleBox(tool)).toHaveValue("Heading 4");
	await menuButton(tool, "Outline").click();
	await expectAccessible(page);
	await tool.getByRole("menuitem", { name: "Demote to Body Text" }).click();
	await expect(styleBox(tool)).toHaveValue("Normal");
	await expect(marker(tool, "Background")).toHaveCount(0);

	await choose(tool, "Outline", "Close Outline View");
	await expect(menuButton(tool, "Outline")).toHaveCount(0);
	await expect(pages(tool)).toBeFocused();
});

test("shows levels with keys, and expands a heading by its marker", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openReport(page, tool);
	await page.keyboard.press("Control+Alt+o");
	await expect(marker(tool, "Background")).toBeVisible();
	await page.keyboard.press("Alt+Shift+Digit1");
	await expect(marker(tool, "Background")).toHaveCount(0);
	await expect(text(tool, "Quarterly report")).toHaveCount(0);
	await expect(marker(tool, "Results")).toHaveAttribute("aria-expanded", "false");
	await menuButton(tool, "Outline").focus();
	await marker(tool, "Results").dblclick();
	await expect(pages(tool)).toBeFocused();
	await expect(marker(tool, "Results")).toHaveAttribute("aria-expanded", "true");
	await expect(text(tool, "Sales grew by 12 per cent.")).toBeVisible();
	await page.keyboard.press("Alt+Shift+Equal");
	await expect(text(tool, "Sales grew by 12 per cent.")).toHaveCount(0);
	await page.keyboard.press("Alt+Shift+A");
	await expect(text(tool, "Quarterly report")).toBeVisible();
	await expect(marker(tool, "Background")).toBeVisible();
});

test("drags a heading with what is under it by its marker", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openReport(page, tool);
	await page.keyboard.press("Control+Alt+o");
	await expect(marker(tool, "Results")).toBeVisible();
	const from = await marker(tool, "Results").boundingBox();
	const to = await marker(tool, "Introduction").boundingBox();
	if (from === null || to === null) throw new Error("The markers are not shown");
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(to.x + to.width / 2, to.y + 2, { steps: 4 });
	await page.mouse.up();
	await expect
		.poll(async () => (await topOf(text(tool, "West"))) < (await topOf(text(tool, "Introduction"))))
		.toBe(true);
	await page.keyboard.press("ControlOrMeta+z");
	await expect
		.poll(async () => (await topOf(text(tool, "West"))) > (await topOf(text(tool, "Introduction"))))
		.toBe(true);
});

test("collapses a heading in Print Layout with its triangle and its menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openReport(page, tool);
	const triangle = marker(tool, "Introduction");
	await expect(triangle).toHaveCount(0);
	await text(tool, "Introduction").hover();
	await triangle.click();
	await expect(text(tool, "Background")).toHaveCount(0);
	await text(tool, "Thank you for reading.").hover();
	await expect(triangle).toBeVisible();
	await expect(triangle).toHaveAttribute("aria-expanded", "false");
	await expectAccessible(page);

	await text(tool, "Introduction").click({ button: "right" });
	await tool.getByRole("menuitem", { name: "Expand or Collapse" }).click();
	await tool.getByRole("menuitem", { name: "Expand Heading" }).click();
	await expect(text(tool, "Background")).toBeVisible();
	await expect(triangle).toHaveCount(0);
});
