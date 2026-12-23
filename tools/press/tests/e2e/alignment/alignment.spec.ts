import { expect, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const button = (tool: FrameLocator, name: string) =>
	tool
		.getByRole("toolbar", { name: "Paragraph", exact: true })
		.getByRole("button", { name, exact: true });

test("aligns the paragraph from the toolbar and the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	await expect(button(tool, "Align Left")).toHaveAttribute("aria-pressed", "true");
	const word = pages(tool).getByText("Plan", { exact: true });
	const leftOf = async () => (await word.boundingBox())?.x ?? 0;
	const start = await leftOf();

	await button(tool, "Centre").click();
	await expect(button(tool, "Centre")).toHaveAttribute("aria-pressed", "true");
	await expect(button(tool, "Align Left")).toHaveAttribute("aria-pressed", "false");
	await expect(pages(tool)).toBeFocused();
	const centre = await leftOf();
	expect(centre).toBeGreaterThan(start);

	await page.keyboard.press("ControlOrMeta+r");
	await expect(button(tool, "Align Right")).toHaveAttribute("aria-pressed", "true");
	expect(await leftOf()).toBeGreaterThan(centre);
	await page.keyboard.press("ControlOrMeta+j");
	await expect(button(tool, "Justify")).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("ControlOrMeta+j");
	await expect(button(tool, "Align Left")).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("ControlOrMeta+e");
	await expect(button(tool, "Centre")).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("ControlOrMeta+l");
	await expect(button(tool, "Align Left")).toHaveAttribute("aria-pressed", "true");
});

test("chooses one alignment of the Align menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	const choice = (name: string) => tool.getByRole("menuitemradio", { name, exact: true });
	const openMenu = async () => {
		await tool.getByRole("button", { name: "Format", exact: true }).click();
		await tool.getByRole("menuitem", { name: "Align", exact: true }).click();
	};
	await openMenu();
	await expect(choice("Align Left")).toHaveAttribute("aria-checked", "true");
	await choice("Distribute").click();
	await expect(button(tool, "Align Left")).toHaveAttribute("aria-pressed", "false");
	await openMenu();
	await expect(choice("Distribute")).toHaveAttribute("aria-checked", "true");
	await expect(choice("Align Left")).toHaveAttribute("aria-checked", "false");
});
