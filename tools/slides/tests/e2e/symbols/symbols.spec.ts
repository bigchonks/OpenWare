import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Symbol", exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const code = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Character code" });
const list = (tool: FrameLocator, name: string) => tool.getByRole("listbox", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("combobox", { name, exact: true });
const press = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("button", { name, exact: true }).click();

/** Opens deck.pptx and puts the text cursor at the end of the first slide's title. */
async function editTitle(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await editor(tool).getByText("Quarterly review").click();
	await page.keyboard.press("Control+End");
}

async function openSymbols(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Symbol", exact: true }).click();
	await expect(dialog(tool)).toBeVisible();
}

test("inserts symbols by code and by a double-click, then goes on in the text", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await editTitle(page, tool);
	await openSymbols(tool);
	await expect(code(tool)).toBeFocused();
	await page.keyboard.type("20AC");
	const euro = list(tool, "Symbols").getByRole("option", { name: "Euro Sign", exact: true });
	await expect(euro).toHaveAttribute("aria-selected", "true");
	await expect(euro).toBeInViewport();
	await expect(choice(tool, "Subset")).toHaveValue("currency-symbols");
	await press(tool, "Insert");
	await expect(editor(tool)).toContainText("Quarterly review€");
	const recent = list(tool, "Recently used symbols").getByRole("option");
	await expect(recent).toHaveAccessibleName("Euro Sign");
	await expectAccessible(page);

	await choice(tool, "from").selectOption("ASCII (decimal)");
	await expect(code(tool)).toHaveValue("128");
	await code(tool).fill("177");
	await code(tool).press("Enter");
	await expect(editor(tool)).toContainText("Quarterly review€±");
	await choice(tool, "Subset").selectOption("Arrows");
	await list(tool, "Symbols")
		.getByRole("option", { name: "Rightwards Arrow", exact: true })
		.dblclick();
	await expect(choice(tool, "from")).toHaveValue("Unicode (hex)");
	await expect(editor(tool)).toContainText("Quarterly review€±→");
	await expect(recent).toHaveCount(3);

	await press(tool, "Close");
	await expect(dialog(tool)).toBeHidden();
	await page.keyboard.type("!");
	await expect(editor(tool)).toContainText("Quarterly review€±→!");
});

test("shows a wrong code in the dialog, and the characters of the font chosen", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await editTitle(page, tool);
	await openSymbols(tool);
	await code(tool).fill("zz");
	await press(tool, "Insert");
	await expect(dialog(tool).getByRole("alert")).toContainText("such as 20AC");
	const arrow = list(tool, "Symbols").getByRole("option", {
		name: "Rightwards Arrow",
		exact: true,
	});
	await choice(tool, "Subset").selectOption("Arrows");
	await expect(arrow).toBeVisible();
	await choice(tool, "Font").selectOption("Lato");
	await expect(arrow).toHaveCount(0);
	await expect(choice(tool, "Subset").getByRole("option", { name: "Arrows" })).toHaveCount(0);
	const symbols = list(tool, "Symbols");
	await symbols.getByRole("option", { name: "Space", exact: true }).click();
	for (let row = 0; row < 7; row += 1) await page.keyboard.press("ArrowDown");
	const reached = symbols.getByRole("option", { selected: true });
	await expect(reached).toBeFocused();
	await expect(reached).toHaveAccessibleName("Latin Small Letter T");
	await expect(reached).toBeInViewport();
	await press(tool, "Cancel");
	await expect(editor(tool)).not.toContainText("zz");
	await page.keyboard.press("Escape");
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await expect(tool.getByRole("menuitem", { name: "Symbol", exact: true })).toBeDisabled();
});
