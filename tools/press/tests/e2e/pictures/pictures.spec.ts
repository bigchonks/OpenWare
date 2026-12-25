import { expect, expectAccessible, fixtureFile, test, testFile } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const picture = (tool: FrameLocator, name: string) =>
	tool.getByRole("group", { name, exact: true });

/** A WebP picture of one pixel. */
const WEBP = [
	82, 73, 70, 70, 36, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 32, 24, 0, 0, 0, 48, 1, 0, 157, 1, 42, 1,
	0, 1, 0, 3, 0, 52, 37, 164, 0, 3, 112, 0, 254, 251, 148, 0, 0,
];

type ChosenFile = ReturnType<typeof testFile>;

/** Clicks what asks for files and chooses some. */
async function choose(page: Page, control: Locator, files: ChosenFile[]): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await control.click();
	await (await chooser).setFiles(files);
}

test("inserts pictures from the toolbar and offers the Picture menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	const files = [fixtureFile("press", "photo.png"), fixtureFile("press", "logo.svg")];
	await choose(page, button(tool, "Insert Picture"), files);
	const [photo, logo] = [picture(tool, "Picture 1"), picture(tool, "Picture 2")];
	await expect(logo).toBeVisible();
	const [large, small] = [await photo.boundingBox(), await logo.boundingBox()];
	expect((large?.width ?? 0) / (small?.width ?? 1)).toBeCloseTo(2, 1);
	await button(tool, "Picture").click();
	await expect(item(tool, "Change Picture")).toBeDisabled();
	await expect(item(tool, "Crop")).toBeDisabled();
	await expectAccessible(page);
	await item(tool, "Reset Picture").click();
	await expect(item(tool, "Reset Picture & Size")).toBeVisible();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
});

test("inserts a WebP picture from the Insert menu and changes it from its own menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await button(tool, "Insert").click();
	await choose(page, item(tool, "Pictures"), [testFile("dot.webp", WEBP)]);
	const shown = picture(tool, "Picture 1");
	await expect(shown).toBeVisible();
	await button(tool, "Undo").click();
	await expect(shown).toHaveCount(0);
	await choose(page, button(tool, "Insert Picture"), [fixtureFile("press", "photo.png")]);
	const before = await shown.boundingBox();
	await shown.click({ button: "right" });
	await expect(item(tool, "Group")).toBeDisabled();
	await expect(item(tool, "Order")).toBeDisabled();
	await expectAccessible(page);
	await choose(page, item(tool, "Change Picture"), [fixtureFile("press", "logo.svg")]);
	await expect
		.poll(async () => (await shown.boundingBox())?.height ?? 0)
		.toBeLessThan((before?.height ?? 0) * 0.7);
	await button(tool, "Picture").click();
	await item(tool, "Reset Picture").click();
	await item(tool, "Reset Picture & Size").click();
	const after = await shown.boundingBox();
	expect((after?.width ?? 0) / (before?.width ?? 1)).toBeCloseTo(0.5, 1);
	await button(tool, "Picture").click();
	await item(tool, "Size and Position").click();
	const layout = tool.getByRole("dialog", { name: "Layout" });
	await expect(layout.getByRole("checkbox", { name: "Lock aspect ratio" })).toBeChecked();
});

test("names a file that is no picture, or one that only looks like one", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	const damaged = testFile("cut.webp", WEBP.slice(0, 20));
	for (const file of [testFile("notes.png", "Notes"), damaged]) {
		await choose(page, button(tool, "Insert Picture"), [fixtureFile("press", "photo.png"), file]);
		await expect(tool.getByRole("alert")).toHaveText(
			`Press cannot open ${file.name}. It is not a picture or is damaged.`,
		);
	}
	await expect(picture(tool, "Picture 1")).toHaveCount(0);
});

test("the Insert toolbar opens the table grid and the dialog for a link", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	const toolbar = tool.getByRole("toolbar", { name: "Insert" });
	await toolbar.getByRole("button", { name: "Insert Table" }).click();
	await expect(item(tool, "Insert Table")).toBeVisible();
	await expectAccessible(page);
	await page.keyboard.press("Escape");
	await toolbar.getByRole("button", { name: "Insert Link" }).click();
	await expect(tool.getByRole("dialog", { name: "Insert Link" })).toBeVisible();
	await page.keyboard.press("Escape");
	await toolbar.getByRole("button", { name: "New Comment" }).click();
	await expect(tool.getByRole("textbox", { name: "New comment text" })).toBeVisible();
});
