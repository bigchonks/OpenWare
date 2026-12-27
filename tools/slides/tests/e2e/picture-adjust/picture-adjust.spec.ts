import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const picture = (tool: FrameLocator) =>
	editor(tool).getByRole("group", { name: "Picture 3", exact: true });
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Format Picture" });
const number = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("spinbutton", { name, exact: true });
const slider = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("slider", { name, exact: true });
const pen = (tool: FrameLocator) =>
	tool.getByRole("application", { name: "Set Transparent Colour" });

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

/** The red, green, blue and alpha the page shows at a share of the picture's width and height. */
async function colourAt(page: Page, tool: FrameLocator, across: number, down: number) {
	const bounds = await picture(tool).boundingBox();
	if (bounds === null) throw new Error("The picture does not show");
	const shot = await page.screenshot({
		clip: {
			x: Math.round(bounds.x + bounds.width * across),
			y: Math.round(bounds.y + bounds.height * down),
			width: 1,
			height: 1,
		},
	});
	return page.evaluate(
		async (source) => {
			const image = new Image();
			image.src = source;
			await image.decode();
			const canvas = document.createElement("canvas");
			const context = canvas.getContext("2d");
			context?.drawImage(image, 0, 0);
			return [...(context?.getImageData(0, 0, 1, 1).data ?? [])];
		},
		`data:image/png;base64,${shot.toString("base64")}`,
	);
}

test("adjusts a picture in the Format Picture pane", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertPhoto(page, tool);
	await openMenus(tool, "Format Picture");
	for (const name of ["Fill & Line", "Effects", "Size & Properties", "Picture"]) {
		await expect(pane(tool).getByRole("tab", { name, exact: true })).toBeVisible();
	}
	await pane(tool).getByRole("tab", { name: "Picture", exact: true }).click();
	await expect(number(tool, "Brightness")).toHaveValue("0");
	await expect(number(tool, "Saturation")).toHaveValue("100");
	await expect(number(tool, "Temperature")).toHaveValue("6500");

	await number(tool, "Brightness").fill("40");
	await number(tool, "Brightness").press("Enter");
	await expect(slider(tool, "Brightness")).toHaveValue("40");
	await slider(tool, "Temperature").press("ArrowRight");
	await expect(number(tool, "Temperature")).toHaveValue("6600");

	await number(tool, "Brightness").fill("150");
	await number(tool, "Brightness").press("Enter");
	await expect(tool.getByRole("alert")).toBeVisible();
	await expect(number(tool, "Brightness")).toHaveValue("40");
});

test("corrects, recolours and fades a picture from its menus", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertPhoto(page, tool);
	const before = await colourAt(page, tool, 0.25, 0.5);
	await openMenus(tool, "Colour");
	await choice(tool, "Greyscale").click();
	await expect
		.poll(async () => new Set((await colourAt(page, tool, 0.25, 0.5)).slice(0, 3)).size)
		.toBe(1);
	expect(new Set(before.slice(0, 3)).size).toBeGreaterThan(1);

	await openMenus(tool, "Transparency", "Picture Transparency Options");
	await expect(number(tool, "Transparency")).toHaveValue("0");
	await openMenus(tool, "Transparency");
	await choice(tool, "Transparency: 50%").click();
	await expect(number(tool, "Transparency")).toHaveValue("50");
});

test("makes the colour clicked on the picture transparent", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertPhoto(page, tool);
	const before = await colourAt(page, tool, 0.25, 0.5);
	await openMenus(tool, "Colour", "Set Transparent Colour");
	await expect(pen(tool)).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(pen(tool)).toHaveCount(0);
	expect(await colourAt(page, tool, 0.25, 0.5)).toEqual(before);

	await openMenus(tool, "Colour", "Set Transparent Colour");
	const bounds = await picture(tool).boundingBox();
	if (bounds === null) throw new Error("The picture does not show");
	await page.mouse.click(bounds.x + bounds.width / 4, bounds.y + bounds.height / 2);
	await expect(pen(tool)).toHaveCount(0);
	await expect.poll(() => colourAt(page, tool, 0.25, 0.5)).not.toEqual(before);
});

test("opens and closes the pane from the picture's right-click menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await insertPhoto(page, tool);
	await picture(tool).click({ button: "right" });
	await item(tool, "Format Picture").click();
	await expect(pane(tool)).toBeVisible();
	await picture(tool).click({ button: "right" });
	await item(tool, "Format Picture").click();
	await expect(pane(tool)).toHaveCount(0);
});
