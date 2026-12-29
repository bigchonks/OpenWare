import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const theme = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });

async function openThemes(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Design", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Themes", exact: true }).click();
}

test("gives the document a theme from the Design menu and takes it back", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("ControlOrMeta+Alt+1");
	await page.keyboard.type("Plan the year");
	const heading = pages(tool).getByText("Plan the year").first();
	await expect(heading).toHaveCSS("font-family", /Inter/);
	await openThemes(tool);
	await expect(theme(tool, "Openware")).toBeChecked();
	await expect(theme(tool, "Prism")).toBeInViewport({ ratio: 1 });
	await expect(tool.getByRole("menuitem", { name: "Set as Default" })).toBeInViewport({ ratio: 1 });
	await expectAccessible(page);
	await theme(tool, "Ember").click();
	await expect(heading).toHaveCSS("font-family", /Playfair Display/);
	await expect(pages(tool)).toBeFocused();
	await openThemes(tool);
	await expect(theme(tool, "Ember")).toBeChecked();
	await expect(theme(tool, "Openware")).not.toBeChecked();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await page.keyboard.press("ControlOrMeta+z");
	await expect(heading).toHaveCSS("font-family", /Inter/);
});

test("chooses a theme with the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Design", exact: true }).click();
	await expect(tool.getByRole("menuitem", { name: "Themes", exact: true })).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect(theme(tool, "Openware")).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect(theme(tool, "Slate")).toBeFocused();
	await page.keyboard.press("Enter");
	await openThemes(tool);
	await expect(theme(tool, "Slate")).toBeChecked();
});
