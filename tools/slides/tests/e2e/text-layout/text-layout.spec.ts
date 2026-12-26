import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const box = (tool: FrameLocator) =>
	tool
		.getByRole("region", { name: "Slide editor" })
		.getByRole("group", { name: "Box", exact: true });
const text = (tool: FrameLocator) => box(tool).locator(".object-text");

/** Opens deck.pptx on its third slide with Box, 240 pt wide, selected. */
async function openWithBox(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
	await box(tool).click({ position: { x: 8, y: 8 } });
}

/** Types over the text of Box, then selects the object again. */
async function typeInBox(page: Page, tool: FrameLocator, parts: readonly string[]): Promise<void> {
	await text(tool).getByText("Box").click();
	await page.keyboard.press("ControlOrMeta+a");
	for (const [index, part] of parts.entries()) {
		if (index > 0) await page.keyboard.press("Tab");
		await page.keyboard.type(part);
	}
	await page.keyboard.press("Escape");
}

/** Where the text `word` of Box starts and ends, in points from the left edge of Box. */
async function placeOf(tool: FrameLocator, word: string): Promise<{ left: number; right: number }> {
	return await text(tool).evaluate((element, sought) => {
		const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
		while (walker.nextNode()) {
			const node = walker.currentNode;
			const at = node.textContent?.indexOf(sought) ?? -1;
			if (at < 0) continue;
			const range = document.createRange();
			range.setStart(node, at);
			range.setEnd(node, at + sought.length);
			const [word, frame] = [range.getBoundingClientRect(), element.getBoundingClientRect()];
			const points = 240 / frame.width;
			return {
				left: (word.left - frame.left) * points,
				right: (word.right - frame.left) * points,
			};
		}
		throw new Error(`Box does not hold ${sought}`);
	}, word);
}

test("turns text and puts it in columns from the Format menu", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openWithBox(page, tool);
	await button(tool, "Format").click();
	await item(tool, "Text Direction").click();
	await expect(choice(tool, "Horizontal")).toBeChecked();
	await choice(tool, "Rotate all text 90°").click();
	await expect(text(tool)).toHaveCSS("writing-mode", "vertical-rl");
	await button(tool, "Format").click();
	await item(tool, "Text Direction").click();
	await choice(tool, "Stacked").click();
	await expect(text(tool)).toHaveCSS("text-orientation", "upright");
	await button(tool, "Format").click();
	await item(tool, "Text Direction").click();
	await choice(tool, "Horizontal").click();

	await button(tool, "Format").click();
	await item(tool, "Columns").click();
	await expect(choice(tool, "One Column")).toBeChecked();
	await item(tool, "More Columns").click();
	const dialog = tool.getByRole("dialog", { name: "Columns", exact: true });
	const number = dialog.getByRole("spinbutton", { name: "Number", exact: true });
	await expect(number).toBeFocused();
	await expect(number).toHaveValue("1");
	await number.fill("17");
	await dialog.getByRole("button", { name: "OK", exact: true }).click();
	await expect(dialog.getByRole("alert")).toHaveText("Number must be from 1 to 16.");
	await number.fill("3");
	await dialog.getByRole("spinbutton", { name: "Spacing", exact: true }).fill("0.25");
	await page.keyboard.press("Enter");
	await expect(dialog).toBeHidden();
	await expect(text(tool)).toHaveCSS("column-count", "3");
	await button(tool, "Format").click();
	await item(tool, "Columns").click();
	await expect(choice(tool, "Three Columns")).toBeChecked();
});

test("fills one column before the next", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openWithBox(page, tool);
	await typeInBox(page, tool, [`first ${"word ".repeat(28)}last`]);
	await button(tool, "Align Left").click();
	await button(tool, "Format").click();
	await item(tool, "Columns").click();
	await choice(tool, "Two Columns").click();
	await expect.poll(async () => (await placeOf(tool, "first")).left).toBeLessThan(10);
	await expect.poll(async () => (await placeOf(tool, "last")).left).toBeGreaterThan(115);
	// Text that the columns have no room for goes on below the object, in the same two.
	await expect.poll(async () => (await placeOf(tool, "last")).right).toBeLessThan(240);
});

test("lines text up with the tab stops of the Tabs dialog", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openWithBox(page, tool);
	await typeInBox(page, tool, ["a", "b", "c", "3.25"]);
	await button(tool, "Align Left").click();
	// Default stops are 72 pt apart, from the margin of 7.2 pt.
	await expect.poll(async () => (await placeOf(tool, "b")).left).toBeCloseTo(79.2, 0);

	await button(tool, "Format").click();
	await item(tool, "Tabs").click();
	const dialog = tool.getByRole("dialog", { name: "Tabs", exact: true });
	const press = (name: string) => dialog.getByRole("button", { name, exact: true }).click();
	const position = dialog.getByRole("spinbutton", { name: "Tab stop position", exact: true });
	const stops = dialog.getByRole("listbox", { name: "Tab stops", exact: true });
	await expect(position).toBeFocused();
	const unit = Number(
		await dialog.getByRole("spinbutton", { name: "Default tab stops", exact: true }).inputValue(),
	);
	/** Sets a stop some points from the text's left edge, in the unit the dialog shows. */
	const setStop = async (points: number, alignment: string) => {
		await position.fill(String((points / 72) * unit));
		await dialog.getByRole("radio", { name: alignment, exact: true }).check();
		await press("Set");
	};
	await expect(dialog.getByRole("button", { name: "Set", exact: true })).toBeDisabled();
	await setStop(36, "Left");
	await setStop(108, "Right");
	await setStop(180, "Decimal");
	await setStop(18, "Centre");
	await expect(stops.getByRole("option")).toHaveCount(4);
	await stops.selectOption({ index: 0 });
	await expect(dialog.getByRole("radio", { name: "Centre", exact: true })).toBeChecked();
	await press("Clear");
	await expect(stops.getByRole("option")).toHaveCount(3);
	await press("OK");
	await expect(dialog).toBeHidden();
	await expect.poll(async () => (await placeOf(tool, "b")).left).toBeCloseTo(43.2, 0);
	// Browsers round the widths of characters their own ways.
	await expect.poll(async () => (await placeOf(tool, "c")).right).toBeCloseTo(115.2, 0);
	await expect.poll(async () => (await placeOf(tool, ".25")).left).toBeCloseTo(187.2, -1);

	await button(tool, "Format").click();
	await item(tool, "Paragraph").click();
	await tool
		.getByRole("dialog", { name: "Paragraph", exact: true })
		.getByRole("button", { name: "Tabs", exact: true })
		.click();
	await press("Clear All");
	await press("OK");
	await expect.poll(async () => (await placeOf(tool, "b")).left).toBeCloseTo(79.2, 0);
});

test("fits, insets and wraps text from the Format Shape pane", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openWithBox(page, tool);
	await button(tool, "Format").click();
	await item(tool, "Text Direction").click();
	await item(tool, "More Options").click();
	const section = tool.getByRole("group", { name: "Text Box", exact: true });
	const radio = (name: string) => section.getByRole("radio", { name, exact: true });
	await expect(radio("Do not Autofit")).toBeChecked();
	const height = async () => (await box(tool).boundingBox())?.height ?? 0;
	const before = await height();
	await radio("Resize shape to fit text").check();
	await expect.poll(height).toBeLessThan(before);
	await radio("Shrink text on overflow").check();
	await typeInBox(page, tool, ["many words ".repeat(5)]);
	await expect
		.poll(() => text(tool).evaluate((element) => element.scrollHeight <= element.clientHeight))
		.toBe(true);

	const margin = section.getByRole("spinbutton", { name: "Left margin", exact: true });
	await margin.fill("0");
	await margin.press("Enter");
	await expect(text(tool)).toHaveCSS("padding-left", "0px");
	const wrap = section.getByRole("checkbox", { name: "Wrap text in shape", exact: true });
	await expect(wrap).toBeChecked();
	await wrap.uncheck();
	await expect(text(tool)).toHaveCSS("white-space", "pre");
	await wrap.scrollIntoViewIfNeeded();
	await section.getByRole("button", { name: "Columns", exact: true }).click();
	await expect(tool.getByRole("dialog", { name: "Columns", exact: true })).toBeVisible();
});
