import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

type Place = readonly [x: number, y: number];

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const check = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemcheckbox", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });
const handles = (tool: FrameLocator) => editor(tool).locator("[data-adjusts]");
const points = (tool: FrameLocator) =>
	editor(tool).locator("[data-outline-point]:not([data-outline-handle])");

/** Opens deck.pptx on its third slide, which holds Box and Circle, and selects Box. */
async function openBox(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await object(tool, "Box").click();
}

async function changeShape(tool: FrameLocator, name: string): Promise<void> {
	await button(tool, "Format").click();
	await item(tool, "Change Shape").click();
	await item(tool, "Basic Shapes").click();
	await item(tool, name).click();
}

async function editPoints(tool: FrameLocator): Promise<void> {
	await button(tool, "Format").click();
	await check(tool, "Edit Points").click();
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
	await page.mouse.up();
}

/** The middle of what a locator finds, in the window. */
async function middle(found: ReturnType<typeof handles>): Promise<Place> {
	const box = await found.boundingBox();
	if (box === null) throw new Error("It is not shown");
	return [box.x + box.width / 2, box.y + box.height / 2];
}

test("changes a shape and adjusts it with its yellow handle", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openBox(page, tool);
	await expect(handles(tool)).toHaveCount(0);
	await changeShape(tool, "Isosceles Triangle");
	await expect(handles(tool)).toHaveCount(1);
	const [x, y] = await middle(handles(tool));
	await drag(page, [x, y], [x + 40, y]);
	await expect.poll(async () => (await middle(handles(tool)))[0]).toBeCloseTo(x + 40, -0.5);
	await page.keyboard.press("Control+z");
	await expect.poll(async () => (await middle(handles(tool)))[0]).toBeCloseTo(x, -0.5);
});

test("moves, adds and deletes points of an outline", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openBox(page, tool);
	await editPoints(tool);
	await expect(points(tool)).toHaveCount(4);
	const [first, second] = [await middle(points(tool).nth(0)), await middle(points(tool).nth(1))];

	const between: Place = [(first[0] + second[0]) / 2, (first[1] + second[1]) / 2];
	await page.mouse.click(...between);
	await expect(points(tool)).toHaveCount(5);

	await drag(page, first, [first[0] - 30, first[1] - 20]);
	await expect
		.poll(async () => (await middle(points(tool).nth(0)))[0])
		.toBeCloseTo(first[0] - 30, -0.5);

	await page.keyboard.down("Control");
	await page.mouse.click(...between);
	await page.keyboard.up("Control");
	await expect(points(tool)).toHaveCount(4);

	await page.keyboard.press("Escape");
	await expect(points(tool)).toHaveCount(0);
});

test("changes a point with the menu of a right-click", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openBox(page, tool);
	// Text that is being edited has a menu of its own.
	await page.keyboard.press("Escape");
	await object(tool, "Box").click({ button: "right" });
	await check(tool, "Edit Points").click();
	await expect(points(tool)).toHaveCount(4);

	await page.mouse.click(...(await middle(points(tool).nth(1))), { button: "right" });
	await item(tool, "Smooth Point").click();
	await expect(editor(tool).locator("[data-outline-handle]")).toHaveCount(2);

	await page.mouse.click(...(await middle(points(tool).nth(1))), { button: "right" });
	await item(tool, "Delete Point").click();
	await expect(points(tool)).toHaveCount(3);

	await page.mouse.click(...(await middle(points(tool).nth(0))), { button: "right" });
	await item(tool, "Exit Edit Points").click();
	await expect(points(tool)).toHaveCount(0);
});

test("reroutes a connector to the nearest connection points", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openBox(page, tool);
	const at = await onSlide(tool);
	await button(tool, "Format").click();
	await expect(item(tool, "Reroute Connectors")).toBeDisabled();
	await page.keyboard.press("Escape");
	await button(tool, "Insert").click();
	await item(tool, "Shapes").click();
	await item(tool, "Lines").click();
	await item(tool, "Line").click();
	const box = await object(tool, "Box").boundingBox();
	if (box === null) throw new Error("Box is not drawn");
	// From the far side of Box to the near side of Circle.
	await drag(page, [box.x, box.y + box.height / 2], at([599, 291]));
	const glued = editor(tool).locator(".line-ends__handle--glued");
	await expect(glued).toHaveCount(2);
	const before = await middle(glued.first());
	await button(tool, "Format").click();
	await item(tool, "Reroute Connectors").click();
	await expect.poll(async () => (await middle(glued.first()))[0]).toBeGreaterThan(before[0] + 20);
	await expect(glued).toHaveCount(2);
});
