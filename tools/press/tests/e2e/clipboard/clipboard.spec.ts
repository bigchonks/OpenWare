import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const line = (tool: FrameLocator, text: string) => pages(tool).getByText(text, { exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

/** Chooses an item of the Edit menu. */
async function edit(tool: FrameLocator, name: string): Promise<void> {
	await button(tool, "Edit").click();
	await item(tool, name).click();
}

/** Selects as many characters as `count` from the start of the document on. */
async function selectFirst(page: Page, count: number): Promise<void> {
	await page.keyboard.press("ControlOrMeta+Home");
	for (let index = 0; index < count; index += 1) await page.keyboard.press("Shift+ArrowRight");
}

/** Hands the document a paste of what another app copied. */
async function pasteFromOther(
	tool: FrameLocator,
	copy: { text?: string; html?: string; picture?: number[] },
): Promise<void> {
	await pages(tool).evaluate((host, { text, html, picture }) => {
		const data = new DataTransfer();
		if (text !== undefined) data.setData("text/plain", text);
		if (html !== undefined) data.setData("text/html", html);
		if (picture !== undefined) {
			data.items.add(new File([new Uint8Array(picture)], "photo.png", { type: "image/png" }));
		}
		const given = { clipboardData: data, bubbles: true, cancelable: true };
		host.dispatchEvent(new ClipboardEvent("paste", given));
	}, copy);
}

test("cuts, copies and pastes from the Edit menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("One two three");
	await button(tool, "Edit").click();
	for (const name of ["Cut", "Copy", "Copy as Markdown"]) {
		await expect(item(tool, name)).toBeDisabled();
	}
	await expect(item(tool, "Paste")).toBeEnabled();
	await expectAccessible(page);
	await item(tool, "Paste").click();
	await expect(tool.getByRole("alert")).toContainText("press Ctrl+V");

	await selectFirst(page, 3);
	await edit(tool, "Cut");
	await expect(line(tool, " two three")).toBeVisible();
	await page.keyboard.press("End");
	await edit(tool, "Paste");
	await expect(line(tool, " two three One")).toBeVisible();
	await button(tool, "Edit").click();
	await expect(item(tool, "Undo Paste")).toBeVisible();
});

test("copies as Markdown from the menu of the text", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("ControlOrMeta+b");
	await page.keyboard.type("Bold");
	await line(tool, "Bold").dblclick();
	await line(tool, "Bold").click({ button: "right" });
	const names = tool.getByRole("menu", { name: "Text" }).getByRole("menuitem");
	await expect(names.nth(0)).toHaveAccessibleName(/^Cut/);
	await expect(names.nth(1)).toHaveAccessibleName(/^Copy/);
	await expect(names.nth(2)).toHaveAccessibleName("Copy as Markdown");
	await expect(names.nth(3)).toHaveAccessibleName(/^Paste/);
	await names.nth(2).click();
	await page.keyboard.press("End");
	await page.keyboard.press("Enter");
	await page.keyboard.press("ControlOrMeta+v");
	await expect(line(tool, "**Bold**")).toBeVisible();
});

test("cuts, copies and pastes with the Insert and Delete keys", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("ab");
	await selectFirst(page, 1);
	await page.keyboard.press("Control+Insert");
	await page.keyboard.press("End");
	await page.keyboard.press("ControlOrMeta+v");
	await expect(line(tool, "aba")).toBeVisible();
	await selectFirst(page, 2);
	await page.keyboard.press("Shift+Delete");
	await expect(line(tool, "a")).toBeVisible();
	await page.keyboard.press("End");
	await page.keyboard.press("ControlOrMeta+v");
	await expect(line(tool, "aab")).toBeVisible();
});

test("drags selected text, copies it with Ctrl held, and puts the cursor where it is clicked", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("quick brown fox");
	const box = async (text: string) => {
		const area = await line(tool, text).boundingBox();
		if (area === null) throw new Error("The text is not drawn");
		return area;
	};
	const dragLastWord = async (text: string) => {
		const { x, y, width, height } = await box(text);
		await line(tool, text).dblclick({ position: { x: width - 6, y: height / 2 } });
		await page.mouse.move(x + width - 6, y + height / 2);
		await page.mouse.down();
		await page.mouse.move(x + width / 2, y + height / 2, { steps: 4 });
		await page.mouse.move(x + 1, y + height / 2, { steps: 4 });
	};
	await dragLastWord("quick brown fox");
	await page.mouse.up();
	await expect(line(tool, "fox quick brown")).toBeVisible();

	await dragLastWord("fox quick brown");
	await page.keyboard.down("Control");
	const { x, y, height } = await box("fox quick brown");
	await page.mouse.move(x + 2, y + height / 2);
	await page.mouse.up();
	await page.keyboard.up("Control");
	await expect(line(tool, "brown fox quick brown")).toBeVisible();

	await page.waitForTimeout(600);
	await page.mouse.click(x + 1, y + height / 2);
	await page.keyboard.type("A ");
	await expect(line(tool, "A brown fox quick brown")).toBeVisible();
});

test("pastes text, web content and pictures that other apps copied", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await pasteFromOther(tool, { text: "One\r\nTwo", html: "<p>Not this</p>" });
	await expect(line(tool, "One")).toBeVisible();
	await expect(line(tool, "Two")).toBeVisible();
	await page.keyboard.press("Enter");
	await pasteFromOther(tool, { html: "<h1>Three</h1><p>Four</p>" });
	await expect(line(tool, "Four")).toBeVisible();
	const photo = fixtureFile("press", "photo.png");
	await pasteFromOther(tool, { picture: [...photo.buffer] });
	await expect(tool.getByRole("group", { name: "Picture 1", exact: true })).toBeVisible();
	await page.keyboard.type(" after");
	await expect(pages(tool)).toContainText("after");
});
