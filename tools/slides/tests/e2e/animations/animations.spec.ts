import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Animation Pane" });

/** Opens deck.pptx at its slide 3 with Box selected. */
async function selectBox(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: /Numbers/ }).click();
	await editor(tool)
		.getByRole("group", { name: "Box" })
		.click({ position: { x: 5, y: 5 } });
}

/** Opens the Animations menu, and one of its submenus. */
async function openMenu(tool: FrameLocator, submenu?: string): Promise<void> {
	await button(tool, "Animations").click();
	if (submenu !== undefined) {
		await tool.getByRole("menuitem", { name: submenu, exact: true }).click();
	}
}

async function choose(tool: FrameLocator, submenu: string, name: string): Promise<void> {
	await openMenu(tool, submenu);
	await tool.getByRole("menuitemradio", { name, exact: true }).click();
}

test("gives an effect, its option and its start from the Animations menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	const item = (name: string) => tool.getByRole("menuitemradio", { name, exact: true });
	await selectBox(page, tool);
	await openMenu(tool);
	await expect(item("None")).toBeChecked();
	await expect(tool.getByRole("menuitem", { name: "Preview", exact: true })).toBeDisabled();
	await expect(tool.getByRole("menuitem", { name: "Start", exact: true })).toBeDisabled();
	await page.keyboard.press("Escape");

	await choose(tool, "Entrance", "Fly In");
	await openMenu(tool, "Effect Options");
	await expect(item("From Bottom")).toBeChecked();
	await item("From Left").click();
	await openMenu(tool, "Effect Options");
	await expect(item("From Left")).toBeChecked();
	await expect(item("From Bottom")).not.toBeChecked();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await choose(tool, "Start", "After Previous");
	await openMenu(tool, "Start");
	await expect(item("After Previous")).toBeChecked();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");

	await openMenu(tool);
	await item("None").click();
	await openMenu(tool);
	await expect(item("None")).toBeChecked();
});

test("chooses any entrance effect in its dialog", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	const dialog = tool.getByRole("dialog", { name: "Change Entrance Effect" });
	await selectBox(page, tool);
	await openMenu(tool, "Entrance");
	await tool.getByRole("menuitem", { name: "More Entrance Effects", exact: true }).click();
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole("option", { name: "Appear", exact: true })).toBeFocused();
	await expect(dialog.getByRole("checkbox", { name: "Preview Effect" })).toBeChecked();
	await dialog.getByRole("option", { name: "Checkerboard", exact: true }).click();
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await openMenu(tool);
	await expect(tool.getByRole("menuitemradio", { name: "None", exact: true })).toBeChecked();
	await tool.getByRole("menuitem", { name: "Entrance", exact: true }).click();
	await tool.getByRole("menuitem", { name: "More Entrance Effects", exact: true }).click();
	await dialog.getByRole("option", { name: "Checkerboard", exact: true }).click();
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await openMenu(tool, "Effect Options");
	await expect(tool.getByRole("menuitemradio", { name: "Across", exact: true })).toBeChecked();
});

test("sets the duration and the delay in the Animation Pane", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	const duration = pane(tool).getByRole("spinbutton", { name: "Duration" });
	const delay = pane(tool).getByRole("spinbutton", { name: "Delay" });
	await selectBox(page, tool);
	await openMenu(tool);
	await tool.getByRole("menuitemcheckbox", { name: "Animation Pane", exact: true }).click();
	await expect(duration).toBeDisabled();
	await choose(tool, "Emphasis", "Spin");
	await expect(duration).toHaveValue("2");
	await duration.fill("1.5");
	await duration.press("Enter");
	await delay.fill("0.25");
	await delay.press("Enter");
	await expect(delay).toHaveValue("0.25");
	await duration.fill("0");
	await duration.press("Enter");
	await expect(tool.getByRole("alert")).toContainText("59");
	await expect(duration).toHaveValue("1.5");
	await pane(tool).getByRole("combobox", { name: "Start" }).selectOption("With Previous");
	await openMenu(tool, "Start");
	await expect(
		tool.getByRole("menuitemradio", { name: "With Previous", exact: true }),
	).toBeChecked();
});

test("plays the effects of the slide in the slide editor", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	// The slide that plays lies over the one that is edited.
	const played = editor(tool).getByRole("group", { name: "Box", includeHidden: true });
	await selectBox(page, tool);
	await choose(tool, "Emphasis", "Spin");
	await expect(played).toHaveCount(1);
	await openMenu(tool);
	await tool.getByRole("menuitem", { name: "Preview", exact: true }).click();
	await expect(played).toHaveCount(2);
	await expect(played).toHaveCount(1);
});
