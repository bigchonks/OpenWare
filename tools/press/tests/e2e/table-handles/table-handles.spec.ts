import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const cell = (tool: FrameLocator, row: number, column: number) =>
	tool.getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });
const table = (tool: FrameLocator) => tool.getByRole("group", { name: "Table 1", exact: true });
const handle = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name: `${name} table 1`, exact: true });

/** Inserts a table of 3 columns and 2 rows, the cursor in its first cell. */
async function insertTable(tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Table", exact: true }).click();
	await tool.getByRole("menuitem", { name: "3x2 Table", exact: true }).click();
	await expect(pages(tool)).toBeFocused();
}

async function boxOf(shown: Locator) {
	const box = await shown.boundingBox();
	if (box === null) throw new Error("It is not shown");
	return box;
}

interface Point {
	readonly x: number;
	readonly y: number;
}

/** Drags from a point by a distance and leaves the button pressed. */
async function pull(page: Page, from: Point, by: Point): Promise<void> {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x + by.x / 2, from.y + by.y / 2);
	await page.mouse.move(from.x + by.x, from.y + by.y);
}

async function drag(page: Page, from: Point, by: Point): Promise<void> {
	await pull(page, from, by);
	await page.mouse.up();
}

async function middleOf(shown: Locator): Promise<Point> {
	const { x, y, width, height } = await boxOf(shown);
	return { x: x + width / 2, y: y + height / 2 };
}

/** The middle of the right side of a cell. */
async function rightOf(shown: Locator): Promise<Point> {
	const { x, y, width, height } = await boxOf(shown);
	return { x: x + width, y: y + height / 2 };
}

/** The middle of the bottom of a cell. */
async function bottomOf(shown: Locator): Promise<Point> {
	const { x, y, width, height } = await boxOf(shown);
	return { x: x + width / 2, y: y + height };
}

async function widthOf(shown: Locator): Promise<number> {
	return (await boxOf(shown)).width;
}

function expectNear(actual: number, expected: number): void {
	expect(Math.abs(actual - expected), `${actual} is about ${expected}`).toBeLessThan(2);
}

test("moves a table by its move handle, and Escape leaves it", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(tool);
	const before = await boxOf(cell(tool, 1, 1));
	const from = await middleOf(handle(tool, "Move"));
	await pull(page, from, { x: 60, y: 120 });
	await page.keyboard.press("Escape");
	await page.mouse.up();
	expectNear((await boxOf(cell(tool, 1, 1))).y, before.y);
	await drag(page, from, { x: 60, y: 120 });
	const after = await boxOf(cell(tool, 1, 1));
	expectNear(after.x, before.x + 60);
	expectNear(after.y, before.y + 120);
	await expectAccessible(page);
	await page.keyboard.press("ControlOrMeta+z");
	expectNear((await boxOf(cell(tool, 1, 1))).y, before.y);
});

test("sizes a table by its sizing handle, with Shift in proportion", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(tool);
	const before = await boxOf(cell(tool, 1, 1));
	await drag(page, await middleOf(handle(tool, "Resize")), { x: -90, y: 80 });
	const after = await boxOf(cell(tool, 1, 1));
	expectNear(after.x, before.x);
	expectNear(after.width, before.width - 30);
	expectNear(after.height, before.height + 40);
	await page.keyboard.down("Shift");
	await drag(page, await middleOf(handle(tool, "Resize")), { x: 60, y: 0 });
	await page.keyboard.up("Shift");
	const larger = await boxOf(cell(tool, 1, 1));
	expectNear(larger.width, after.width + 20);
	expectNear(larger.height / after.height, larger.width / after.width);
});

test("drags the borders between columns and below rows", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(tool);
	const [first, second] = [cell(tool, 1, 1), cell(tool, 1, 2)];
	const before = await boxOf(first);
	await drag(page, await rightOf(first), { x: 40, y: 0 });
	expectNear(await widthOf(first), before.width + 40);
	expectNear(await widthOf(second), before.width - 40);
	await page.keyboard.down("Shift");
	await drag(page, await rightOf(first), { x: -20, y: 0 });
	await page.keyboard.up("Shift");
	expectNear(await widthOf(first), before.width + 20);
	expectNear(await widthOf(second), before.width - 40);
	await drag(page, await bottomOf(first), { x: 0, y: 30 });
	expectNear((await boxOf(first)).height, before.height + 30);
	await expect(table(tool)).toBeAttached();
});

test("shows the widths and heights while Alt is held, and fits a column on a double-click", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertTable(tool);
	await page.keyboard.type("word");
	const first = cell(tool, 1, 1);
	const before = await widthOf(first);
	const lengths = tool.locator(".table-rulers__part");
	await page.keyboard.down("Alt");
	await pull(page, await rightOf(first), { x: 30, y: 0 });
	await expect(lengths).toHaveCount(5);
	await expect(lengths.first()).toHaveText(/^\d+\.\d\d cm$/);
	await page.mouse.up();
	await page.keyboard.up("Alt");
	await expect(lengths).toHaveCount(0);
	const edge = await rightOf(first);
	await page.mouse.dblclick(edge.x, edge.y);
	expect(await widthOf(first)).toBeLessThan(before / 2);
	await expect(first).toHaveText("word");
});
