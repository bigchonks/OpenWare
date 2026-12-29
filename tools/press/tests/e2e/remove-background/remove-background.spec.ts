import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const picture = (tool: FrameLocator) => tool.getByRole("group", { name: "Picture 1", exact: true });
const tint = (tool: FrameLocator) => tool.locator(".removal-frame canvas");

/** The opacity of the tint at a share of the picture across and down. */
async function tintAt(tool: FrameLocator, across: number, down: number): Promise<number> {
	return tint(tool).evaluate(
		(canvas: HTMLCanvasElement, place) => {
			const [x, y] = [canvas.width * place.across, canvas.height * place.down];
			return canvas.getContext("2d")?.getImageData(x, y, 1, 1).data[3] ?? -1;
		},
		{ across, down },
	);
}

async function insertPicture(page: Page, tool: FrameLocator, name: string): Promise<void> {
	await expect(tool.getByRole("textbox", { name: "Document" })).toBeFocused();
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "Insert Picture").click();
	await (await chooser).setFiles(fixtureFile("press", name));
	await expect(picture(tool)).toBeVisible();
}

/** Opens the submenu, whose own item is the first of the two with its name. */
async function openMenu(tool: FrameLocator): Promise<void> {
	await button(tool, "Picture").click();
	await item(tool, "Remove Background").first().click();
}

async function startRemoving(tool: FrameLocator): Promise<void> {
	await openMenu(tool);
	await item(tool, "Remove Background").last().click();
	await expect(tint(tool)).toBeVisible();
}

test("tints the background, takes marks and keeps the changes on Enter", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertPicture(page, tool, "subject.png");
	await openMenu(tool);
	await expectAccessible(page);
	await expect(choice(tool, "Mark Areas to Keep")).toBeDisabled();
	await item(tool, "Remove Background").last().click();
	await expect.poll(() => tintAt(tool, 0.05, 0.05)).toBeGreaterThan(0);
	expect(await tintAt(tool, 0.5, 0.5)).toBe(0);
	await openMenu(tool);
	await choice(tool, "Mark Areas to Remove").click();
	const box = await picture(tool).boundingBox();
	if (box === null) throw new Error("The picture is not shown");
	await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.5, { steps: 3 });
	await expect(tool.locator(".removal-frame__mark")).toBeVisible();
	await page.mouse.up();
	await expect.poll(() => tintAt(tool, 0.5, 0.5)).toBeGreaterThan(0);
	await page.keyboard.press("Enter");
	await expect(tint(tool)).toHaveCount(0);
	await expect(button(tool, "Undo")).toBeEnabled();
});

test("a click outside keeps the changes, and Discard All Changes takes them back", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertPicture(page, tool, "subject.png");
	const before = await picture(tool).locator("image").getAttribute("href");
	await startRemoving(tool);
	const box = await picture(tool).boundingBox();
	if (box === null) throw new Error("The picture is not shown");
	await page.mouse.click(box.x + box.width + 60, box.y + box.height + 60);
	await expect(tint(tool)).toHaveCount(0);
	await expect(picture(tool).locator("image")).not.toHaveAttribute("href", before ?? "");
	await startRemoving(tool);
	await openMenu(tool);
	await item(tool, "Discard All Changes").click();
	await expect(tint(tool)).toHaveCount(0);
	await expect(picture(tool).locator("image")).toHaveAttribute("href", before ?? "");
});
