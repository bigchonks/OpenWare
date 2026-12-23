import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const options = (tool: FrameLocator) =>
	tool.getByRole("listbox", { name: "Slides" }).getByRole("option");
const option = (tool: FrameLocator, name: string) =>
	tool.getByRole("listbox", { name: "Slides" }).getByRole("option", { name, exact: true });
const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status" });

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(options(tool)).toHaveCount(3);
}

async function expectSlides(tool: FrameLocator, names: readonly string[]): Promise<void> {
	await expect(options(tool)).toHaveCount(names.length);
	for (const [index, name] of names.entries()) {
		await expect(options(tool).nth(index)).toHaveAttribute("aria-label", name);
	}
}

test("copies, moves and deletes slides with the thumbnail pane's keys", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await option(tool, "Numbers").click();
	await page.keyboard.press("ControlOrMeta+ArrowUp");
	await expectSlides(tool, ["Quarterly review", "Numbers", "Agenda"]);
	await expect(option(tool, "Numbers")).toBeFocused();
	await page.keyboard.press("ControlOrMeta+Shift+ArrowUp");
	await expectSlides(tool, ["Numbers", "Quarterly review", "Agenda"]);
	await page.keyboard.press("ControlOrMeta+d");
	await expectSlides(tool, ["Numbers", "Numbers", "Quarterly review", "Agenda"]);
	for (const left of [3, 2, 1, 0]) {
		await page.keyboard.press("Delete");
		await expect(options(tool)).toHaveCount(left);
	}
	await page.keyboard.press("ControlOrMeta+m");
	await expect(status(tool)).toHaveText("Slide 1 of 1");
});

test("adds a slide with a layout and hides it from the Slide menu", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const menu = tool.getByRole("button", { name: "Slide", exact: true });
	await menu.click();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("ArrowRight");
	await expect(tool.getByRole("menuitem", { name: "Title Slide", exact: true })).toBeFocused();
	await page.keyboard.press("ArrowLeft");
	const withLayout = tool.getByRole("menuitem", { name: "New Slide with Layout", exact: true });
	await expect(withLayout).toBeFocused();
	await withLayout.click();
	await tool.getByRole("menuitem", { name: "Blank", exact: true }).click();
	await expectSlides(tool, ["Quarterly review", "Slide 2", "Agenda", "Numbers"]);

	const hide = tool.getByRole("menuitemcheckbox", { name: "Hide Slide", exact: true });
	await menu.click();
	await expect(hide).toHaveAttribute("aria-checked", "false");
	await hide.click();
	await menu.click();
	await expect(hide).toHaveAttribute("aria-checked", "true");
});

test("drags thumbnails to move them, or to copy them with Ctrl held", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const top = { targetPosition: { x: 40, y: 4 } };
	await option(tool, "Numbers").dragTo(option(tool, "Agenda"), top);
	await expectSlides(tool, ["Quarterly review", "Numbers", "Agenda"]);
	await expect(option(tool, "Numbers")).toHaveAttribute("aria-selected", "true");
	await page.keyboard.down("Control");
	await option(tool, "Agenda").dragTo(option(tool, "Quarterly review"), top);
	await page.keyboard.up("Control");
	await expectSlides(tool, ["Agenda", "Quarterly review", "Numbers", "Agenda"]);
	await expect(status(tool)).toHaveText("Slide 1 of 4");
});

test("opens a menu for the thumbnail under a right-click", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await option(tool, "Agenda").click({ button: "right" });
	await expect(status(tool)).toHaveText("Slide 2 of 3");
	await page.keyboard.press("Escape");
	await expect(tool.getByRole("menu")).toHaveCount(0);
	await expect(option(tool, "Agenda")).toBeFocused();
	await option(tool, "Agenda").click({ button: "right" });
	await tool.getByRole("menuitem", { name: "Delete Slide", exact: true }).click();
	await expectSlides(tool, ["Quarterly review", "Numbers"]);
	await expect(option(tool, "Numbers")).toBeFocused();
});
