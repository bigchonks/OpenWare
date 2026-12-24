import { expect, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const box = (tool: FrameLocator) =>
	tool
		.getByRole("toolbar", { name: "Styles", exact: true })
		.getByRole("combobox", { name: "Style", exact: true });

test("applies styles from the box, by a typed name and by the keys", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	await expect(box(tool)).toHaveValue("Normal");
	await box(tool).click();
	await expect(tool.getByRole("option", { name: "Heading 3", exact: true })).toBeHidden();
	await tool.getByRole("option", { name: "Heading 2", exact: true }).click();
	await expect(box(tool)).toHaveValue("Heading 2");
	await expect(pages(tool)).toBeFocused();

	await box(tool).click();
	await expect(tool.getByRole("option", { name: "Heading 3", exact: true })).toBeVisible();
	await page.keyboard.type("Titl");
	await expect(box(tool)).toHaveValue("Title");
	await page.keyboard.press("Enter");
	await expect(box(tool)).toHaveValue("Title");

	await box(tool).fill("Fancy");
	await page.keyboard.press("Enter");
	await expect(tool.getByRole("alert")).toHaveText("There is no style named Fancy.");
	await expect(box(tool)).toHaveValue("Title");

	await page.keyboard.press("ControlOrMeta+Alt+Digit1");
	await expect(box(tool)).toHaveValue("Heading 1");
	await page.keyboard.press("ControlOrMeta+Shift+KeyL");
	await expect(box(tool)).toHaveValue("List Bullet");
	await page.keyboard.press("ControlOrMeta+Shift+KeyN");
	await expect(box(tool)).toHaveValue("Normal");
});

test("applies styles from the Format menu and clears them there", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	const choice = (name: string) => tool.getByRole("menuitemradio", { name, exact: true });
	const openStyles = async () => {
		await tool.getByRole("button", { name: "Format", exact: true }).click();
		await tool.getByRole("menuitem", { name: "Styles", exact: true }).click();
	};
	await openStyles();
	await expect(choice("Normal")).toHaveAttribute("aria-checked", "true");
	await choice("Strong").click();
	await expect(box(tool)).toHaveValue("Strong");
	await openStyles();
	await choice("Intense Quote").click();
	await openStyles();
	await expect(choice("Normal")).toHaveAttribute("aria-checked", "false");
	const styles = tool.getByRole("menu", { name: "Styles", exact: true });
	await styles.getByRole("menuitem", { name: "Clear Formatting", exact: true }).click();
	await expect(box(tool)).toHaveValue("Normal");
});

test("keeps the last item of the Styles menu in reach in a low window", async ({
	page,
	openTool,
}) => {
	await page.setViewportSize({ width: 1024, height: 560 });
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Format", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Styles", exact: true }).click();
	const styles = tool.getByRole("menu", { name: "Styles", exact: true });
	await page.keyboard.press("End");
	const last = styles.getByRole("menuitem", { name: "Clear Formatting", exact: true });
	await expect(last).toBeFocused();
	await expect(last).toBeInViewport({ ratio: 1 });
});
