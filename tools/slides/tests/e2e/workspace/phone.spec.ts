import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

// Only Chromium lets a test drag a finger.
test.skip(({ browserName }) => browserName !== "chromium", "This browser drags no finger in tests");
test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const slides = (tool: FrameLocator) => tool.getByRole("listbox", { name: "Slides" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });

async function boxOf(part: Locator) {
	const box = await part.boundingBox();
	if (box === null) throw new Error("It does not show");
	return box;
}

/** Opens deck.pptx by the menus behind the Menu button, and shows its slide 3. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Menu", exact: true }).tap();
	await tool.getByRole("button", { name: "File", exact: true }).tap();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).tap();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await slides(tool).getByRole("option", { name: "Numbers" }).tap();
	await expect(object(tool, "Box")).toBeVisible();
}

/** Drags a finger from one point of the page to another. */
async function dragFinger(page: Page, from: [number, number], to: [number, number]) {
	const touch = await page.context().newCDPSession(page);
	const send = (type: "touchStart" | "touchMove" | "touchEnd", points: [number, number][]) =>
		touch.send("Input.dispatchTouchEvent", {
			type,
			touchPoints: points.map(([x, y]) => ({ x, y })),
		});
	const [middleX, middleY] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
	await send("touchStart", [from]);
	await send("touchMove", [[middleX, middleY]]);
	await send("touchMove", [to]);
	await send("touchEnd", []);
}

test("closes the menus once an item ran, and gives the slide half of the height", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await expect(tool.getByRole("button", { name: "File", exact: true })).toBeHidden();
	const { width, height } = await boxOf(editor(tool));
	expect(width).toBe(390);
	expect(height).toBeGreaterThan(332);
});

test("drags a selected object with a finger, and leaves others where they are", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const box = object(tool, "Box");
	const before = await boxOf(box);
	const from: [number, number] = [before.x + 10, before.y + 12];
	const to: [number, number] = [from[0] + 20, from[1] + 60];
	await dragFinger(page, from, to);
	expect(await boxOf(box)).toEqual(before);
	await page.touchscreen.tap(...from);
	await dragFinger(page, from, to);
	await expect.poll(async () => (await boxOf(box)).y - before.y).toBeGreaterThan(40);
});

test("crops a picture with a finger, and leaves it in its place", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Insert Picture", exact: true }).tap();
	await (await chooser).setFiles(fixtureFile("slides", "photo.png"));
	const picture = object(tool, "Picture 3");
	await expect(picture).toBeVisible();
	await tool.getByRole("button", { name: "Menu", exact: true }).tap();
	await tool.getByRole("button", { name: "Picture", exact: true }).tap();
	await tool.getByRole("menuitem", { name: "Crop", exact: true }).tap();
	await tool.getByRole("menuitemcheckbox", { name: "Crop", exact: true }).tap();
	await expect(editor(tool).locator("[data-crops]")).toHaveCount(8);
	const { x, y, width, height } = await boxOf(picture);
	const middle = y + height / 2;
	await dragFinger(page, [x + 2, middle], [x + 32, middle]);
	await expect.poll(async () => (await boxOf(picture)).width).toBeCloseTo(width - 30, 0);
	expect((await boxOf(picture)).x).toBeCloseTo(x + 30, 0);
});

test("adds to the selection by taps while Select Several is on", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await tool.getByRole("button", { name: "Select Several" }).tap();
	await slides(tool).getByRole("option", { name: "Agenda" }).tap();
	await expect(slides(tool).getByRole("option", { selected: true })).toHaveCount(2);
});
