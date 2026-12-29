import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const scheme = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });

async function openSchemes(tool: FrameLocator, menu: string): Promise<void> {
	await tool.getByRole("button", { name: "Design", exact: true }).click();
	await item(tool, menu).click();
}

test("changes the colours, the fonts and the effects from the Design menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("ControlOrMeta+Alt+1");
	await page.keyboard.type("Plan the year");
	const heading = pages(tool).getByText("Plan the year").first();
	await openSchemes(tool, "Colours");
	await expect(scheme(tool, "Openware")).toBeChecked();
	await expect(item(tool, "Customise Colours")).toBeInViewport({ ratio: 1 });
	await expectAccessible(page);
	await scheme(tool, "Harbor").click();
	await openSchemes(tool, "Colours");
	await expect(scheme(tool, "Harbor")).toBeChecked();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await openSchemes(tool, "Fonts");
	await expect(item(tool, "Customise Fonts")).toBeInViewport({ ratio: 1 });
	await expectAccessible(page);
	await scheme(tool, "Ember").click();
	await expect(heading).toHaveCSS("font-family", /Playfair Display/);
	await openSchemes(tool, "Effects");
	await expectAccessible(page);
	await scheme(tool, "Raised").click();
	await openSchemes(tool, "Effects");
	await expect(scheme(tool, "Raised")).toBeChecked();
});

test("saves colours of the user's own, and deletes them with a right-click", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await openSchemes(tool, "Colours");
	await item(tool, "Customise Colours").click();
	const dialog = tool.getByRole("dialog", { name: "Create New Theme Colours" });
	const name = dialog.getByRole("textbox", { name: "Name" });
	const accent = dialog.getByRole("button", { name: "Accent 1", exact: true });
	await expect(name).toHaveValue("Custom 1");
	await expectAccessible(page);
	await accent.click();
	await item(tool, "Dark Red").click();
	await expect(accent).toHaveAccessibleDescription("Dark Red");
	await dialog.getByRole("button", { name: "Reset" }).click();
	await expect(accent).toHaveAccessibleDescription("#2563EB");
	await accent.click();
	await item(tool, "Dark Red").click();
	await name.fill("");
	await dialog.getByRole("button", { name: "Save" }).click();
	await expect(dialog.getByRole("alert")).toHaveText("Enter a name.");
	await name.fill("Brick");
	await dialog.getByRole("button", { name: "Save" }).click();
	await expect(dialog).toBeHidden();
	await openSchemes(tool, "Colours");
	await expect(scheme(tool, "Brick")).toBeChecked();
	await scheme(tool, "Brick").click({ button: "right" });
	await item(tool, "Delete").click();
	await openSchemes(tool, "Colours");
	await expect(scheme(tool, "Openware")).toBeVisible();
	await expect(scheme(tool, "Brick")).toHaveCount(0);
});

test("saves fonts of the user's own", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan the year");
	await openSchemes(tool, "Fonts");
	await item(tool, "Customise Fonts").click();
	const dialog = tool.getByRole("dialog", { name: "Create New Theme Fonts" });
	await expect(dialog.getByRole("combobox", { name: "Heading font" })).toHaveValue("Inter");
	await dialog.getByRole("combobox", { name: "Body font" }).selectOption("Lato");
	await expectAccessible(page);
	await dialog.getByRole("textbox", { name: "Name" }).fill("Mono");
	await page.keyboard.press("Enter");
	await expect(dialog).toBeHidden();
	await expect(pages(tool).getByText("Plan the year").first()).toHaveCSS("font-family", /Lato/);
	await openSchemes(tool, "Fonts");
	await expect(scheme(tool, "Mono")).toBeChecked();
});
