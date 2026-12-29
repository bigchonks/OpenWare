import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });

async function openDesign(tool: FrameLocator, menu: string): Promise<void> {
	await tool.getByRole("button", { name: "Design", exact: true }).click();
	await item(tool, menu).click();
}

test("restyles the document with a style set, and takes that back", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("ControlOrMeta+Alt+1");
	await page.keyboard.type("Plan the year");
	const heading = pages(tool).getByText("Plan the year").first();
	const isBold = () => heading.evaluate((each) => getComputedStyle(each).fontWeight);
	expect(await isBold()).toBe("400");
	await openDesign(tool, "Style Sets");
	await expect(choice(tool, "Openware")).toBeChecked();
	await expectAccessible(page);
	await choice(tool, "Banner").click();
	await expect.poll(isBold).toBe("700");
	await openDesign(tool, "Style Sets");
	await expect(choice(tool, "Banner")).toBeChecked();
	await item(tool, "Reset to the Default Style Set").click();
	await expect.poll(isBold).toBe("400");
});

test("saves a style set of the user's own, and deletes it with a right-click", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await openDesign(tool, "Style Sets");
	await item(tool, "Save as a New Style Set").click();
	const dialog = tool.getByRole("dialog", { name: "Save as a New Style Set" });
	const name = dialog.getByRole("textbox", { name: "Name" });
	await expect(name).toHaveValue("Custom 1");
	await expectAccessible(page);
	await name.fill("");
	await dialog.getByRole("button", { name: "Save" }).click();
	await expect(dialog.getByRole("alert")).toHaveText("Enter a name.");
	await name.fill("House");
	await dialog.getByRole("button", { name: "Save" }).click();
	await expect(dialog).toBeHidden();
	await openDesign(tool, "Style Sets");
	await choice(tool, "House").click();
	await openDesign(tool, "Style Sets");
	await expect(choice(tool, "House")).toBeChecked();
	await choice(tool, "House").click({ button: "right" });
	await item(tool, "Delete").click();
	await openDesign(tool, "Style Sets");
	await expect(choice(tool, "Openware")).toBeVisible();
	await expect(choice(tool, "House")).toHaveCount(0);
});

test("sets the paragraph spacing of the document", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await openDesign(tool, "Paragraph Spacing");
	await expect(choice(tool, "Default")).toBeChecked();
	await expect(item(tool, "Custom Paragraph Spacing")).toBeInViewport({ ratio: 1 });
	await expectAccessible(page);
	await choice(tool, "Double").click();
	await openDesign(tool, "Paragraph Spacing");
	await expect(choice(tool, "Double")).toBeChecked();
});
