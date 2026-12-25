import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const list = (tool: FrameLocator) => tool.getByRole("listbox", { name: "Slides" });
const options = (tool: FrameLocator) => list(tool).getByRole("option");
const header = (tool: FrameLocator, name: string) =>
	list(tool).getByRole("group", { name, exact: true });

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(options(tool)).toHaveCount(3);
}

async function chooseSection(tool: FrameLocator, item: string): Promise<void> {
	await tool.getByRole("button", { name: "Slide", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Section", exact: true }).click();
	await tool.getByRole("menuitem", { name: item, exact: true }).click();
}

/** Opens the deck with Body added at slide 2, by Add Section and its dialog. */
async function openWithBody(page: Page, tool: FrameLocator): Promise<void> {
	await openDeck(page, tool);
	await options(tool).nth(1).click();
	await chooseSection(tool, "Add Section");
	const name = tool.getByRole("dialog", { name: "Rename Section" }).getByRole("textbox");
	await expect(name).toHaveValue("Untitled Section");
	await expectAccessible(page);
	await page.keyboard.type("Body");
	await tool.getByRole("button", { name: "Rename", exact: true }).click();
	await expect(header(tool, "Body")).toBeVisible();
	await expect(header(tool, "Default Section")).toBeVisible();
}

async function expectSlides(tool: FrameLocator, names: readonly string[]): Promise<void> {
	await expect(options(tool)).toHaveCount(names.length);
	for (const [index, name] of names.entries()) {
		await expect(options(tool).nth(index)).toHaveAttribute("aria-label", name);
	}
}

test("adds a section, then renames it and moves it from its header's menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openWithBody(page, tool);
	await header(tool, "Body").click({ button: "right" });
	await tool.getByRole("menuitem", { name: "Rename Section", exact: true }).click();
	await page.keyboard.type("Main");
	await page.keyboard.press("Enter");
	await header(tool, "Main").click({ button: "right" });
	const down = tool.getByRole("menuitem", { name: "Move Section Down", exact: true });
	await expect(down).toBeDisabled();
	await tool.getByRole("menuitem", { name: "Move Section Up", exact: true }).click();
	await expectSlides(tool, ["Agenda", "Numbers", "Quarterly review"]);
	await expect(list(tool).getByRole("group").first()).toHaveAttribute("aria-label", "Main");
});

test("collapses a section by its arrow and the keyboard, and selects its slides", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openWithBody(page, tool);
	const body = header(tool, "Body");
	await body.click();
	await expect(list(tool).getByRole("option", { selected: true })).toHaveCount(2);
	await body.click({ position: { x: 14, y: 16 } });
	await expectSlides(tool, ["Quarterly review"]);
	await expect(body).toContainText("2 slides");
	await expect(body).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect(options(tool)).toHaveCount(3);
	await page.keyboard.press("ArrowLeft");
	await expect(options(tool)).toHaveCount(1);
	await expectAccessible(page);
	await chooseSection(tool, "Expand All");
	await chooseSection(tool, "Remove All Sections");
	await expect(list(tool).getByRole("group")).toHaveCount(0);
	await expect(options(tool)).toHaveCount(3);
});

test("drags a header to move its section, and a slide into another one", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openWithBody(page, tool);
	await header(tool, "Body").dragTo(header(tool, "Default Section"));
	await expectSlides(tool, ["Agenda", "Numbers", "Quarterly review"]);
	await options(tool)
		.nth(2)
		.dragTo(options(tool).nth(0), { targetPosition: { x: 40, y: 4 } });
	await expectSlides(tool, ["Quarterly review", "Agenda", "Numbers"]);
	await header(tool, "Default Section").press("ArrowLeft");
	await expect(header(tool, "Default Section")).toContainText("0 slides");
});
