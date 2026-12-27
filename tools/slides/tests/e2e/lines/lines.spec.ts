import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

type Place = readonly [x: number, y: number];

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });

/** Opens deck.pptx on its third slide, which holds Box and Circle. */
async function openShapes(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await expect(object(tool, "Box")).toBeVisible();
}

/** Chooses a shape in Insert > Shapes > Lines. */
async function chooseLine(tool: FrameLocator, name: string): Promise<void> {
	await button(tool, "Insert").click();
	await item(tool, "Shapes").click();
	await item(tool, "Lines").click();
	await item(tool, name).click();
}

/** Gives where points of a slide 960 points wide are in the window. */
async function onSlide(tool: FrameLocator): Promise<(place: Place) => Place> {
	const slide = await editor(tool).locator(".slide-view").boundingBox();
	if (slide === null) throw new Error("The slide is not drawn");
	const scale = slide.width / 960;
	return ([x, y]) => [slide.x + x * scale, slide.y + y * scale];
}

async function drag(page: Page, from: Place, to: Place): Promise<void> {
	await page.mouse.move(...from);
	await page.mouse.down();
	await page.mouse.move(...to, { steps: 5 });
}

test("glues a connector to the shapes it joins, and follows them", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openShapes(page, tool);
	const at = await onSlide(tool);
	await chooseLine(tool, "Connector: Elbow");
	const dots = editor(tool).locator(".connection-dots__dot");
	await page.mouse.move(...at([360, 180]));
	await expect(dots).toHaveCount(4);
	await drag(page, at([481, 203]), at([599, 291]));
	await expect(dots).toHaveCount(8);
	await page.mouse.up();
	await expect(dots).toHaveCount(0);
	const connector = object(tool, "Connector: Elbow 2");
	await expect(connector).toBeVisible();
	await expect(editor(tool).locator(".line-ends__handle--glued")).toHaveCount(2);
	const before = await connector.boundingBox();

	await drag(page, at([690, 290]), at([690, 390]));
	await page.mouse.up();
	await expect
		.poll(async () => (await connector.boundingBox())?.height)
		.toBeGreaterThan((before?.height ?? 0) * 1.5);
});

test("drags the end of a line loose with its handle", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openShapes(page, tool);
	const at = await onSlide(tool);
	await chooseLine(tool, "Line");
	await drag(page, at([480, 202.5]), at([560, 202.5]));
	await page.mouse.up();
	const glued = editor(tool).locator(".line-ends__handle--glued");
	await expect(glued).toHaveCount(1);
	await drag(page, at([480, 202.5]), at([400, 450]));
	await page.mouse.up();
	await expect(glued).toHaveCount(0);
	const line = await object(tool, "Straight Connector 2").boundingBox();
	expect(line?.x).toBeCloseTo(at([400, 0])[0], -1);
	await page.keyboard.press("Control+z");
	await expect(glued).toHaveCount(1);
});

test("draws paths by clicks and by dragging", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openShapes(page, tool);
	const at = await onSlide(tool);
	await chooseLine(tool, "Freeform: Shape");
	const corners: Place[] = [
		[60, 420],
		[160, 420],
		[110, 500],
	];
	for (const corner of [...corners, ...corners.slice(0, 1)]) {
		await page.mouse.click(...at(corner));
	}
	await expect(object(tool, "Freeform: Shape 2")).toBeVisible();
	await expect(editor(tool).locator(".path-drawing")).toHaveCount(0);

	await chooseLine(tool, "Curve");
	await page.mouse.click(...at([240, 480]));
	await page.mouse.click(...at([320, 420]));
	await page.mouse.dblclick(...at([400, 480]));
	await expect(object(tool, "Freeform: Shape 3")).toBeVisible();

	await chooseLine(tool, "Freeform: Scribble");
	await drag(page, at([500, 440]), at([560, 490]));
	await page.mouse.move(...at([620, 440]), { steps: 5 });
	await page.mouse.up();
	await expect(object(tool, "Freeform: Scribble 4")).toBeVisible();

	await chooseLine(tool, "Curve");
	await page.mouse.click(...at([700, 480]));
	await page.keyboard.press("Escape");
	await expect(editor(tool).locator(".path-drawing")).toHaveCount(0);
});
