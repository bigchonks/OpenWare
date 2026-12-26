import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const dialog = (tool: FrameLocator, name = "Sort Text") =>
	tool.getByRole("dialog", { name, exact: true });
const button = (within: Locator, name: string) => within.getByRole("button", { name, exact: true });
const box = (within: Locator, name: string) => within.getByRole("combobox", { name, exact: true });
const choice = (within: Locator, name: string) => within.getByRole("radio", { name, exact: true });
const key = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("group", { name, exact: true });

async function typeLines(page: Page, tool: FrameLocator, lines: readonly string[]) {
	await expect(pages(tool)).toBeFocused();
	for (const [index, line] of lines.entries()) {
		if (index > 0) await page.keyboard.press("Enter");
		await page.keyboard.type(line);
	}
	await expect(pages(tool)).toContainText(lines.at(-1) ?? "");
}

async function openDialog(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Format", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Sort", exact: true }).click();
	await expect(dialog(tool)).toBeVisible();
}

/** Checks that some texts stand on the page one below another. */
async function expectInOrder(tool: FrameLocator, texts: readonly string[]): Promise<void> {
	await expect(async () => {
		const tops = await Promise.all(
			texts.map(async (text) => {
				const place = await pages(tool).getByText(text, { exact: true }).first().boundingBox();
				return place?.y ?? 0;
			}),
		);
		expect(tops).toEqual([...tops].sort((one, other) => one - other));
		expect(new Set(tops).size).toBe(texts.length);
	}).toPass();
}

test("sorts paragraphs by two fields in the Sort Text dialog", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeLines(page, tool, ["Smith-Zoe", "Jones-Amy", "Smith-Adam"]);
	await openDialog(tool);
	await expect(box(dialog(tool), "Sort by")).toHaveValue("Paragraphs");
	await expect(box(key(tool, "Sort by"), "Type")).toHaveValue("Text");
	await expect(choice(key(tool, "Sort by"), "Ascending")).toBeChecked();
	await expect(choice(dialog(tool), "No header row")).toBeChecked();
	await expect(box(dialog(tool), "Then by")).toBeDisabled();
	await expectAccessible(page);

	await button(dialog(tool), "Options").click();
	const options = dialog(tool, "Sort Options");
	await expect(options.getByRole("checkbox", { name: "Sort column only" })).toBeDisabled();
	await choice(options, "Other").check();
	await expect(options.getByRole("textbox", { name: "Other separator" })).toHaveValue("-");
	await expectAccessible(page);
	await button(options, "OK").click();
	await expect(options).toBeHidden();

	await box(dialog(tool), "Sort by").selectOption("Field 1");
	await box(dialog(tool), "Then by").selectOption("Field 2");
	await expect(box(dialog(tool), "Then by (third key)")).toBeEnabled();
	await button(dialog(tool), "OK").click();
	await expect(dialog(tool)).toBeHidden();
	await expectInOrder(tool, ["Jones-Amy", "Smith-Adam", "Smith-Zoe"]);
	await page.keyboard.press("ControlOrMeta+z");
	await expectInOrder(tool, ["Smith-Zoe", "Jones-Amy", "Smith-Adam"]);
});

test("names the columns of a table by its header row and shows a problem", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Table", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Insert Table", exact: true }).click();
	const inserting = dialog(tool, "Insert Table");
	await inserting.getByRole("spinbutton", { name: "Number of columns" }).fill("2");
	await inserting.getByRole("spinbutton", { name: "Number of rows" }).fill("3");
	await button(inserting, "OK").click();
	await expect(inserting).toBeHidden();
	await expect(pages(tool)).toBeFocused();
	for (const [index, text] of ["Name", "Age", "Zoe", "30", "Amy", "7"].entries()) {
		if (index > 0) await page.keyboard.press("Tab");
		await page.keyboard.type(text);
	}
	await openDialog(tool);
	await expect(box(dialog(tool), "Sort by").locator("option")).toHaveText(["Column 1", "Column 2"]);
	await choice(dialog(tool), "Header row").check();
	await expect(box(dialog(tool), "Sort by").locator("option")).toHaveText(["Name", "Age"]);
	await button(dialog(tool), "Options").click();
	const options = dialog(tool, "Sort Options");
	await choice(options, "Other").check();
	await options.getByRole("textbox", { name: "Other separator" }).fill("");
	await button(options, "OK").click();
	await button(dialog(tool), "OK").click();
	await expect(dialog(tool).getByRole("alert")).toHaveText(
		"Other separator must be one character.",
	);
	await button(dialog(tool), "Options").click();
	await choice(options, "Other").check();
	await options.getByRole("textbox", { name: "Other separator" }).fill(";");
	await button(options, "OK").click();
	await button(dialog(tool), "OK").click();
	await expect(dialog(tool)).toBeHidden();
	await expectInOrder(tool, ["Name", "Amy", "Zoe"]);
});
