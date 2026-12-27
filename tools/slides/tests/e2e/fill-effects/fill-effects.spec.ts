import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const box = (tool: FrameLocator) =>
	tool
		.getByRole("region", { name: "Slide editor" })
		.getByRole("group", { name: "Box", exact: true });
/** The path that the box is filled along. */
const outline = (tool: FrameLocator) => box(tool).locator("svg > path").first();
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Format Shape" });
const radio = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("radio", { name, exact: true });
const field = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("spinbutton", { name, exact: true });

/** Opens deck.pptx on its third slide, which holds Box, and selects Box. */
async function openBox(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await box(tool).click({ position: { x: 5, y: 5 } });
}

/** Opens Format > Shape Fill, and the submenus named in it. */
async function openFills(tool: FrameLocator, ...submenus: readonly string[]): Promise<void> {
	await button(tool, "Format").click();
	for (const name of ["Shape Fill", ...submenus]) await item(tool, name).click();
}

/** Opens the Format Shape pane at Fill with the box selected. */
async function openPane(page: Page, tool: FrameLocator): Promise<void> {
	await openBox(page, tool);
	await openFills(tool, "Gradient", "More Gradients");
	await expect(radio(tool, "Solid fill")).toBeFocused();
}

/** Sets a number of the pane. */
async function setField(tool: FrameLocator, name: string, value: string): Promise<void> {
	await field(tool, name).fill(value);
	await field(tool, name).press("Enter");
}

test("fills with a gradient from the Format menu", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openBox(page, tool);
	await openFills(tool, "Gradient", "Light Variations");
	await expect(tool.getByRole("menu", { name: "Light Variations" })).toBeInViewport({ ratio: 1 });
	await item(tool, "Linear Down").click();
	const gradient = box(tool).locator("linearGradient");
	await expect(gradient.locator("stop")).toHaveCount(2);
	await expect(outline(tool)).toHaveCSS("fill", /^url\(/);

	await openFills(tool, "Gradient", "Dark Variations", "From Centre");
	await expect(box(tool).locator("radialGradient")).toHaveCount(1);
	await openFills(tool, "Gradient", "No Gradient");
	await expect(outline(tool)).toHaveCSS("fill", /^rgb\(/);
});

test("offers fills only while a shape is selected", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openBox(page, tool);
	await page.keyboard.press("Escape");
	await openFills(tool);
	for (const name of ["Picture", "Gradient", "Texture"]) {
		await expect(item(tool, name)).toBeDisabled();
	}
});

test("fills with a picture and with a texture", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openBox(page, tool);
	const chooser = page.waitForEvent("filechooser");
	await openFills(tool, "Picture");
	await (await chooser).setFiles(fixtureFile("slides", "photo.png"));
	await expect(box(tool).locator("svg > g > image")).toHaveCount(1);

	await openFills(tool, "Texture");
	const gallery = tool.getByRole("menu", { name: "Texture", exact: true });
	await expect(gallery.getByRole("menuitem")).toHaveCount(25);
	await expect(gallery).toBeInViewport({ ratio: 1 });
	await item(tool, "Canvas").click();
	await expect(box(tool).locator("pattern image")).toHaveCount(1);
	await openFills(tool, "Texture", "More Textures");
	await expect(radio(tool, "Picture or texture fill")).toBeFocused();

	const tile = pane(tool).getByRole("checkbox", { name: "Tile picture as texture" });
	await expect(tile).toBeChecked();
	await setField(tool, "Scale X", "50");
	await expect(field(tool, "Scale X")).toHaveValue("50");
	await pane(tool).getByRole("combobox", { name: "Mirror type" }).selectOption("Both");
	await expect(box(tool).locator("pattern image")).toHaveCount(4);
	await tile.uncheck();
	await expect(field(tool, "Offset X")).toHaveCount(0);
	await expect(box(tool).locator("pattern")).toHaveCount(0);
});

test("sets the stops of a gradient in the Format Shape pane", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openPane(page, tool);
	await radio(tool, "Gradient fill").check();
	const stops = pane(tool).getByRole("group", { name: "Gradient stops" }).getByRole("slider");
	await expect(stops).toHaveCount(2);
	await expect(pane(tool).getByRole("button", { name: "Remove gradient stop" })).toBeDisabled();
	await pane(tool).getByRole("button", { name: "Add gradient stop" }).click();
	await expect(stops).toHaveCount(3);
	await expect(field(tool, "Position")).toHaveValue("50");
	await stops.nth(1).press("ArrowRight");
	await expect(field(tool, "Position")).toHaveValue("51");
	await expect(stops.nth(1)).toBeFocused();
	await setField(tool, "Brightness", "-20");
	await expect(field(tool, "Brightness")).toHaveValue("-20");

	await pane(tool).getByRole("combobox", { name: "Type" }).selectOption("Rectangular");
	await expect(field(tool, "Angle")).toBeDisabled();
	await pane(tool)
		.getByRole("combobox", { name: "Direction" })
		.selectOption("From Top Left Corner");
	await expect(box(tool).locator("pattern path")).toHaveCount(2);
	await pane(tool).getByRole("button", { name: "Preset gradients" }).click();
	await item(tool, "Medium Gradient - Accent 3").click();
	await expect(pane(tool).getByRole("combobox", { name: "Type" })).toHaveValue("linear");
	await expect(field(tool, "Angle")).toHaveValue("90");
	await setField(tool, "Angle", "30");
	await expect(field(tool, "Angle")).toHaveValue("30");
});

test("drags a gradient stop", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openPane(page, tool);
	await radio(tool, "Gradient fill").check();
	const bar = pane(tool).getByRole("group", { name: "Gradient stops" });
	await bar.scrollIntoViewIfNeeded();
	const [place, stop] = [
		await bar.boundingBox(),
		await bar.getByRole("slider").first().boundingBox(),
	];
	if (place === null || stop === null) throw new Error("The bar is not shown");
	await page.mouse.move(stop.x + stop.width / 2, stop.y + stop.height / 2);
	await page.mouse.down();
	await page.mouse.move(place.x + place.width / 2, stop.y + stop.height / 2, { steps: 4 });
	await page.mouse.up();
	await expect(bar.getByRole("slider").first()).toHaveAttribute("aria-valuenow", /^(49|50|51)$/);
});

test("fills with a pattern in the Format Shape pane", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openPane(page, tool);
	await radio(tool, "Pattern fill").check();
	const patterns = pane(tool).getByRole("group", { name: "Patterns" }).getByRole("button");
	await expect(patterns).toHaveCount(48);
	await expect(patterns.first()).toHaveAttribute("aria-pressed", "true");
	await pane(tool).getByRole("button", { name: "Small checker board", exact: true }).click();
	await expect(patterns.first()).toHaveAttribute("aria-pressed", "false");
	await pane(tool).getByRole("button", { name: "Foreground", exact: true }).click();
	await item(tool, "Accent 2").click();
	const front = box(tool).locator("pattern path").last();
	await expect(front).toHaveCSS("fill", "rgb(234, 88, 12)");
});
