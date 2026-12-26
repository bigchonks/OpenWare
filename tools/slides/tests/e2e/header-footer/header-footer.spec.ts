import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const dialog = (tool: FrameLocator, name: string) =>
	tool.getByRole("dialog", { name, exact: true });

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(editor(tool)).toContainText("Quarterly review");
}

async function chooseInsert(tool: FrameLocator, item: string): Promise<void> {
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await tool.getByRole("menuitem", { name: item, exact: true }).click();
}

const selectSlide = (tool: FrameLocator, index: number) =>
	tool.getByRole("listbox", { name: "Slides" }).getByRole("option").nth(index).click();

test("puts a footer, a number and a date on every slide but the title slide", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await chooseInsert(tool, "Header & Footer");
	const asked = dialog(tool, "Header and Footer");
	const check = (name: string) => asked.getByRole("checkbox", { name, exact: true });
	await expect(asked.getByRole("tab", { name: "Slide", exact: true })).toBeFocused();
	await expect(asked.getByRole("radio", { name: "Fixed" })).toBeDisabled();
	await check("Date and time").check();
	await expect(asked.getByRole("combobox", { name: "Format Date and Time" })).toBeEnabled();
	await asked.getByRole("radio", { name: "Fixed" }).check();
	await asked.getByRole("textbox", { name: "Fixed date" }).fill("1 May 2027");
	await check("Slide number").check();
	await check("Footer").check();
	await asked.getByRole("textbox", { name: "Footer text" }).fill("Openware Ltd");
	await check("Don't show on title slide").check();
	await expectAccessible(page);
	await asked.getByRole("button", { name: "Apply to All" }).click();
	await expect(asked).toBeHidden();
	await expect(editor(tool)).not.toContainText("Openware Ltd");
	await selectSlide(tool, 1);
	await expect(editor(tool)).toContainText("Openware Ltd");
	await expect(editor(tool)).toContainText("1 May 2027");
});

test("sets the header of notes pages on the second tab", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await chooseInsert(tool, "Header & Footer");
	const asked = dialog(tool, "Header and Footer");
	await page.keyboard.press("ArrowRight");
	await expect(asked.getByRole("tab", { name: "Notes and Handouts" })).toBeFocused();
	await expect(asked.getByRole("checkbox", { name: "Page number" })).toBeChecked();
	await expect(asked.getByRole("button", { name: "Apply", exact: true })).toHaveCount(0);
	await asked.getByRole("checkbox", { name: "Header" }).check();
	await asked.getByRole("textbox", { name: "Header text" }).fill("Draft");
	await expectAccessible(page);
	await asked.getByRole("textbox", { name: "Header text" }).press("Enter");
	await expect(asked).toBeHidden();
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitemradio", { name: "Notes Page", exact: true }).click();
	await expect(tool.getByText("Draft", { exact: true }).first()).toBeVisible();
});

test("inserts the date and the slide number at the text cursor", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await editor(tool).getByText("Quarterly review").click();
	await page.keyboard.press("Control+End");
	await chooseInsert(tool, "Slide Number");
	await expect(editor(tool)).toContainText("Quarterly review1");
	await page.keyboard.type(" ");
	await chooseInsert(tool, "Date & Time");
	const asked = dialog(tool, "Date and Time");
	const formats = asked.getByRole("listbox", { name: "Available formats" });
	await expect(formats).toBeFocused();
	await expect(formats.getByRole("option")).toHaveCount(13);
	await asked.getByRole("combobox", { name: "Language" }).selectOption("English (United Kingdom)");
	await formats.selectOption({ index: 2 });
	const date = await formats.getByRole("option").nth(2).textContent();
	await asked.getByRole("checkbox", { name: "Update automatically" }).check();
	await expectAccessible(page);
	await asked.getByRole("button", { name: "OK" }).click();
	await expect(asked).toBeHidden();
	await expect(editor(tool)).toContainText(`Quarterly review1 ${date}`);
	await page.keyboard.type("!");
	await expect(editor(tool)).toContainText(`${date}!`);

	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await chooseInsert(tool, "Slide Number");
	await expect(dialog(tool, "Header and Footer")).toBeVisible();
});
