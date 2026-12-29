import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const picture = (tool: FrameLocator) => tool.getByRole("group", { name: "Picture 1", exact: true });
const image = (tool: FrameLocator) => picture(tool).locator("image");

/** Inserts a picture, which is then selected. */
async function insertPicture(page: Page, tool: FrameLocator): Promise<void> {
	await expect(tool.getByRole("textbox", { name: "Document" })).toBeFocused();
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "Insert Picture").click();
	await (await chooser).setFiles(fixtureFile("press", "photo.png"));
	await expect(picture(tool)).toBeVisible();
}

async function openMenu(tool: FrameLocator, name: string): Promise<void> {
	await button(tool, "Picture").click();
	await item(tool, name).click();
}

test("changes how a picture looks from the Picture menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertPicture(page, tool);
	const plain = await image(tool).getAttribute("href");
	await openMenu(tool, "Corrections");
	await expectAccessible(page);
	await choice(tool, "Brightness: +20% Contrast: -40%").click();
	await expect(image(tool)).not.toHaveAttribute("href", plain ?? "");
	await openMenu(tool, "Transparency");
	await choice(tool, "Transparency: 50%").click();
	await expect(image(tool)).toHaveAttribute("opacity", "0.5");
	await openMenu(tool, "Colour");
	await expect(choice(tool, "No Recolour")).toHaveAttribute("aria-checked", "true");
	await expectAccessible(page);
	await item(tool, "More Variations").click();
	const dialog = tool.getByRole("dialog", { name: "Colours" });
	await dialog.getByRole("button", { name: "OK" }).click();
	await openMenu(tool, "Colour");
	await expect(choice(tool, "No Recolour")).toHaveAttribute("aria-checked", "false");
});

test("makes the colour under a click transparent, unless Escape ends that", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertPicture(page, tool);
	const plain = (await image(tool).getAttribute("href")) ?? "";
	const picking = tool.locator(".press-frame__workspace--sampling");
	await openMenu(tool, "Colour");
	await item(tool, "Set Transparent Colour").click();
	await expect(picking).toHaveCount(1);
	await page.keyboard.press("Escape");
	await expect(picking).toHaveCount(0);
	await expect(image(tool)).toHaveAttribute("href", plain);
	await openMenu(tool, "Colour");
	await item(tool, "Set Transparent Colour").click();
	await picture(tool).click({ position: { x: 60, y: 60 } });
	await expect(picking).toHaveCount(0);
	await expect(image(tool)).not.toHaveAttribute("href", plain);
});

test("sets values in the Format Picture pane, which opens at the section asked for", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertPicture(page, tool);
	await openMenu(tool, "Transparency");
	await item(tool, "Picture Transparency Options").click();
	const pane = tool.getByRole("region", { name: "Format Picture" });
	const field = (name: string) => pane.getByRole("spinbutton", { name, exact: true });
	await expect(field("Transparency")).toBeInViewport();
	const section = pane.getByRole("group", { name: "Picture Transparency", exact: true });
	const presets = section.getByRole("button", { name: "Presets", exact: true });
	await expect(presets).toBeFocused();
	const headerEnd = await pane
		.locator(".panel-header")
		.evaluate((element) => element.getBoundingClientRect().bottom);
	const start = await presets.evaluate((element) => element.getBoundingClientRect().top);
	expect(start).toBeGreaterThanOrEqual(headerEnd);
	await expect(field("Saturation")).toHaveValue("100");
	await expect(field("Temperature")).toHaveValue("6500");
	await expectAccessible(page);
	await field("Brightness").fill("150");
	await field("Brightness").press("Tab");
	await expect(tool.getByRole("alert")).toContainText("Brightness must be between -100 and 100.");
	await expect(field("Brightness")).toHaveValue("0");
	await field("Brightness").fill("30");
	await field("Brightness").press("Tab");
	const slider = pane.getByRole("slider", { name: "Brightness", exact: true });
	await expect(slider).toHaveValue("30");
	await slider.press("ArrowRight");
	await expect(field("Brightness")).toHaveValue("31");
	await pane.getByRole("button", { name: "Reset", exact: true }).click();
	await expect(field("Brightness")).toHaveValue("0");
});
