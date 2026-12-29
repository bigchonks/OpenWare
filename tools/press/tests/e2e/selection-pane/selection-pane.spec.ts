import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Selection", exact: true });
const objects = (tool: FrameLocator) =>
	pane(tool).getByRole("list", { name: "Objects" }).getByRole("listitem");
const row = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("listitem", { name, exact: true });
const nameOf = (tool: FrameLocator, name: string) =>
	row(tool, name).getByRole("button", { name, exact: true });
const drawn = (tool: FrameLocator, name: string) => tool.getByRole("group", { name, exact: true });

/** Draws a square on the first page, its corner at a place on that in CSS pixels. */
async function drawSquare(page: Page, tool: FrameLocator, x: number): Promise<void> {
	await button(tool, "Insert").click();
	await item(tool, "Shapes").click();
	await item(tool, "Rectangles").click();
	await item(tool, "Rectangle").click();
	const corner = await tool.locator("[data-page='0']").boundingBox();
	await page.mouse.click((corner?.x ?? 0) + x, (corner?.y ?? 0) + 190);
}

async function openPane(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	for (const [at, x] of [120, 260, 400].entries()) {
		await drawSquare(page, tool, x);
		await expect(drawn(tool, `Rectangle ${at + 1}`)).toBeVisible();
	}
	await button(tool, "Arrange").click();
	await tool.getByRole("menuitemcheckbox", { name: "Selection Pane", exact: true }).click();
	await expect(objects(tool)).toHaveText(["Rectangle 3", "Rectangle 2", "Rectangle 1"], {
		useInnerText: true,
	});
}

test("selects, hides and shows objects from the list", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openPane(page, tool);
	await nameOf(tool, "Rectangle 1").click();
	await expect(nameOf(tool, "Rectangle 1")).toHaveAttribute("aria-pressed", "true");
	await expect(nameOf(tool, "Rectangle 3")).toHaveAttribute("aria-pressed", "false");
	await nameOf(tool, "Rectangle 2").click({ modifiers: ["ControlOrMeta"] });
	await expect(nameOf(tool, "Rectangle 1")).toHaveAttribute("aria-pressed", "true");
	await expect(nameOf(tool, "Rectangle 2")).toHaveAttribute("aria-pressed", "true");
	await expectAccessible(page);

	await row(tool, "Rectangle 2").getByRole("button", { name: "Hide", exact: true }).click();
	await expect(drawn(tool, "Rectangle 2")).toBeHidden();
	await row(tool, "Rectangle 2").getByRole("button", { name: "Show", exact: true }).click();
	await expect(drawn(tool, "Rectangle 2")).toBeVisible();
	await button(tool, "Hide All").click();
	await expect(drawn(tool, "Rectangle 1")).toBeHidden();
	await expectAccessible(page);
	await button(tool, "Show All").click();
	await expect(drawn(tool, "Rectangle 1")).toBeVisible();

	await pane(tool).getByRole("button", { name: "Close" }).click();
	await expect(pane(tool)).toBeHidden();
	await expect(pages(tool)).toBeFocused();
});

test("renames an object by a double-click and by F2", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openPane(page, tool);
	const box = pane(tool).getByRole("textbox");
	await nameOf(tool, "Rectangle 2").dblclick();
	await expect(box).toBeFocused();
	await page.keyboard.type("Banner");
	await page.keyboard.press("Enter");
	await expect(nameOf(tool, "Banner")).toBeFocused();

	await page.keyboard.press("F2");
	await expect(box).toHaveValue("Banner");
	await expectAccessible(page);
	await box.fill("Rectangle 1");
	await page.keyboard.press("Enter");
	await expect(tool.getByRole("alert")).toContainText(
		"There is already an object named Rectangle 1.",
	);
	await expect(box).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(nameOf(tool, "Banner")).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(nameOf(tool, "Rectangle 1")).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(nameOf(tool, "Rectangle 1")).toHaveAttribute("aria-pressed", "true");
});

test("reorders objects by dragging and with the buttons", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openPane(page, tool);
	const from = await nameOf(tool, "Rectangle 1").boundingBox();
	const to = await nameOf(tool, "Rectangle 3").boundingBox();
	if (from === null || to === null) throw new Error("The list shows no objects");
	await page.mouse.move(from.x + 20, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(to.x + 20, to.y + 2, { steps: 5 });
	await page.mouse.up();
	await expect(objects(tool).first()).toContainText("Rectangle 1");
	await nameOf(tool, "Rectangle 1").click();
	await button(tool, "Send Backwards").click();
	await expect(objects(tool).first()).toContainText("Rectangle 3");
	await button(tool, "Bring Forwards").click();
	await expect(objects(tool).first()).toContainText("Rectangle 1");
});
