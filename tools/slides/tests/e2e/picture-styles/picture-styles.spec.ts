import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const picture = (tool: FrameLocator) =>
	tool
		.getByRole("region", { name: "Slide editor" })
		.getByRole("group", { name: "Picture 3", exact: true });

async function insertPhoto(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "Insert Picture").click();
	await (await chooser).setFiles(fixtureFile("slides", "photo.png"));
	await expect(picture(tool)).toBeVisible();
}

/** Opens the Picture menu, then the submenus named. */
async function openMenus(tool: FrameLocator, ...names: readonly string[]): Promise<void> {
	await button(tool, "Picture").click();
	for (const name of names) await item(tool, name).click();
}

test("frames a picture with a style from the gallery", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertPhoto(page, tool);
	await openMenus(tool, "Picture Styles");
	const gallery = tool.getByRole("menu", { name: "Picture Styles" });
	await expect(gallery.getByRole("menuitem")).toHaveCount(24);
	await item(tool, "Oval Black Frame").click();
	await expect(picture(tool).locator("path").last()).toHaveCSS("stroke-width", "6px");

	await openMenus(tool, "Picture Styles");
	await item(tool, "Perspective Left").click();
	await expect(picture(tool)).toHaveCSS("transform", /^matrix3d/);
});

test("gives a picture a border and effects", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertPhoto(page, tool);
	await openMenus(tool, "Picture Border", "Weight");
	await choice(tool, "4½ pt").click();
	await expect(picture(tool).locator("path").last()).toHaveCSS("stroke-width", "4.5px");

	await openMenus(tool, "Picture Effects", "Bevel");
	await choice(tool, "Round").click();
	await openMenus(tool, "Picture Effects", "Bevel");
	await expect(choice(tool, "Round")).toHaveAttribute("aria-checked", "true");
	await page.keyboard.press("Escape");
	await item(tool, "3-D Rotation").click();
	await item(tool, "3-D Rotation Options").click();
	await expect(tool.getByRole("region", { name: "Format Picture" })).toBeVisible();

	await openMenus(tool, "Picture Effects", "Preset");
});

test("offers the border in a picture's menu", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertPhoto(page, tool);
	await picture(tool).click({ button: "right" });
	await item(tool, "Picture Border").click();
	await item(tool, "Red").click();
	await expect(picture(tool).locator("path").last()).toHaveCSS("stroke", "rgb(255, 0, 0)");
});
