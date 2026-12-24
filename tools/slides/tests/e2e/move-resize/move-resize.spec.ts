import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });
const frames = (tool: FrameLocator) => editor(tool).locator(".object-frames__place--selected");
const outlines = (tool: FrameLocator) => editor(tool).locator(".move-resize__place");
const guides = (tool: FrameLocator) => editor(tool).locator(".move-resize__guide");
const handle = (tool: FrameLocator, name: string) =>
	editor(tool).locator(`[data-handle='${name}']`);

interface Box {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

async function box(locator: Locator): Promise<Box> {
	const bounds = await locator.boundingBox();
	if (bounds === null) throw new Error("The element is not shown");
	return bounds;
}

function centre({ x, y, width, height }: Box): readonly [number, number] {
	return [x + width / 2, y + height / 2];
}

/** Opens deck.pptx on its third slide, which holds Title 1, Box and Circle. Gives the pixels in a point. */
async function openNumbers(page: Page, tool: FrameLocator): Promise<number> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await expect(object(tool, "Box")).toBeVisible();
	return (await box(object(tool, "Box"))).width / 240;
}

/** Drags from a place in the window by a number of pixels, leaving the button pressed. */
async function startDrag(
	page: Page,
	[x, y]: readonly [number, number],
	[across, down]: readonly [number, number],
): Promise<void> {
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + across, y + down, { steps: 4 });
}

/** Expects an object to lie where it did before, moved and grown by a number of pixels. */
async function expectBox(locator: Locator, before: Box, change: Partial<Box>): Promise<void> {
	const { x = 0, y = 0, width = 0, height = 0 } = change;
	const expected = [before.x + x, before.y + y, before.width + width, before.height + height];
	await expect
		.poll(async () => {
			const now = await box(locator);
			const sides = [now.x, now.y, now.width, now.height];
			return Math.max(...sides.map((side, index) => Math.abs(side - (expected[index] ?? 0))));
		})
		.toBeLessThan(1.5);
}

test("moves an object pressed on its text, and copies it with Ctrl", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	const before = await box(object(tool, "Box"));
	await startDrag(page, centre(before), [-70, 40]);
	await expect(outlines(tool)).toHaveCount(1);
	await page.mouse.up();
	await expect(outlines(tool)).toHaveCount(0);
	await expectBox(object(tool, "Box"), before, { x: -70, y: 40 });
	await expect(frames(tool)).toHaveCount(1);
	await expect(editor(tool).getByRole("textbox")).toHaveCount(0);

	const circle = await box(object(tool, "Circle"));
	await page.keyboard.down("Control");
	await startDrag(page, centre(circle), [31, 30]);
	await page.mouse.up();
	await page.keyboard.up("Control");
	await expectBox(object(tool, "Circle"), circle, {});
	await expectBox(editor(tool).getByRole("group", { name: /^Oval/ }), circle, { x: 31, y: 30 });
	await expect(frames(tool)).toHaveCount(1);
});

test("shows smart guides where the object lines up with the slide", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	const scale = await openNumbers(page, tool);
	const before = await box(object(tool, "Box"));
	// Box's centre is 120 pt left of the slide's and 67.5 pt above it.
	await startDrag(page, centre(before), [118 * scale, 69.5 * scale]);
	await expect(guides(tool)).toHaveCount(2);
	await page.mouse.up();
	await expect(guides(tool)).toHaveCount(0);
	await expectBox(object(tool, "Box"), before, { x: 120 * scale, y: 67.5 * scale });
});

test("resizes by the handles, past the opposite side too", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await object(tool, "Box").click({ position: { x: 8, y: 8 } });
	await expect(editor(tool).locator("[data-handle]")).toHaveCount(8);
	const before = await box(object(tool, "Box"));
	await startDrag(page, centre(await box(handle(tool, "bottom-right"))), [40, 30]);
	await expect(outlines(tool)).toHaveCount(1);
	await page.mouse.up();
	await expectBox(object(tool, "Box"), before, { width: 40, height: 30 });

	const across = before.width + 40;
	await startDrag(page, centre(await box(handle(tool, "right"))), [-across - 50, 0]);
	await page.mouse.up();
	await expectBox(object(tool, "Box"), before, {
		x: -50,
		width: 50 - before.width,
		height: 30,
	});
});

test("moves and resizes with the arrow keys, which move the cursor in text", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	const scale = await openNumbers(page, tool);
	const before = await box(object(tool, "Box"));
	await object(tool, "Box").click({ position: { x: 8, y: 8 } });
	for (const key of ["ArrowRight", "ArrowRight", "ControlOrMeta+ArrowDown"]) {
		await page.keyboard.press(key);
	}
	await page.keyboard.press("Shift+ArrowRight");
	await page.keyboard.press("ControlOrMeta+Shift+ArrowUp");
	const after = { x: 12 * scale, y: scale, width: 6 * scale, height: scale };
	await expectBox(object(tool, "Box"), before, after);

	await page.keyboard.press("F2");
	await page.keyboard.press("ArrowLeft");
	await page.keyboard.type("!");
	await expect(object(tool, "Box").locator("p")).toHaveText(["Bo!x"]);
	await expectBox(object(tool, "Box"), before, after);
});

test("tells clicks from drags", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	const words = object(tool, "Title 1").getByText("Numbers");
	const line = await box(words);
	await page.mouse.click(line.x + 2, line.y + line.height / 2);
	await page.keyboard.type("1");
	await expect(object(tool, "Title 1").locator("p")).toHaveText(["1Numbers"]);

	const corner = { position: { x: 8, y: 8 } };
	await object(tool, "Box").click(corner);
	await object(tool, "Circle").click({ modifiers: ["Shift"] });
	await expect(frames(tool)).toHaveCount(2);
	const [square, circle] = [await box(object(tool, "Box")), await box(object(tool, "Circle"))];
	await startDrag(page, [square.x + 8, square.y + 8], [-37, 41]);
	await expect(outlines(tool)).toHaveCount(2);
	await page.mouse.up();
	await expectBox(object(tool, "Circle"), circle, { x: -37, y: 41 });
	await expect(frames(tool)).toHaveCount(2);
	await object(tool, "Box").click({ ...corner, modifiers: ["Shift"] });
	await expect(frames(tool)).toHaveCount(1);
	await object(tool, "Box").click(corner);
	await expect(frames(tool)).toHaveCount(1);
});
