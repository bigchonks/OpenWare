import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const outline = (tool: FrameLocator, name: string) =>
	tool.getByRole("group", { name, exact: true }).locator("path").first();

/** Chooses an item under Insert and draws what it is for with a click on the first page. */
async function draw(page: Page, tool: FrameLocator, path: readonly string[]): Promise<void> {
	await expect(tool.getByRole("textbox", { name: "Document" })).toBeFocused();
	await button(tool, "Insert").click();
	for (const name of path) await item(tool, name).click();
	const corner = await tool.locator("[data-page='0']").boundingBox();
	await page.mouse.click((corner?.x ?? 0) + 150, (corner?.y ?? 0) + 150);
}

async function openFill(tool: FrameLocator): Promise<void> {
	await button(tool, "Shape").click();
	await item(tool, "Shape Fill").click();
}

test("fills a shape from the Shape Fill menu and the Colours dialog", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await draw(page, tool, ["Shapes", "Rectangles", "Rectangle"]);
	const shape = outline(tool, "Rectangle 1");
	await openFill(tool);
	await expectAccessible(page);
	await item(tool, "Dark Red").click();
	await expect(shape).toHaveCSS("fill", "rgb(192, 0, 0)");
	await openFill(tool);
	await item(tool, "More Fill Colours").click();
	const dialog = tool.getByRole("dialog", { name: "Colours" });
	await dialog.getByRole("button", { name: "#FFFFFF" }).first().click();
	await dialog.getByRole("spinbutton", { name: "Transparency" }).fill("50");
	await expectAccessible(page);
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(shape).toHaveCSS("fill", /^rgba\(255, 255, 255, 0\.5/);
	await openFill(tool);
	await expect(
		tool.getByRole("group", { name: "Recent Colours" }).getByRole("menuitem"),
	).toHaveCount(1);
	await item(tool, "No Fill").click();
	await expect(shape).toHaveCSS("fill", "none");
});

test("fills a shape in the Format Shape pane", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await draw(page, tool, ["Text Box", "Draw Text Box"]);
	const shape = outline(tool, "Text Box 1");
	await button(tool, "Shape").click();
	await item(tool, "Text Direction").click();
	await item(tool, "Text Direction Options").click();
	const pane = tool.getByRole("region", { name: "Format Shape" });
	await expect(pane.getByRole("radio", { name: "Solid fill" })).toBeChecked();
	await pane.getByRole("spinbutton", { name: "Transparency" }).fill("20");
	await pane.getByRole("spinbutton", { name: "Transparency" }).press("Enter");
	await expect(shape).toHaveCSS("fill", /^rgba\(255, 255, 255, 0\.8/);
	await expectAccessible(page);
	await pane.getByRole("radio", { name: "No fill" }).check();
	await expect(shape).toHaveCSS("fill", "none");
	await expect(pane.getByRole("spinbutton", { name: "Transparency" })).toHaveCount(0);
});
