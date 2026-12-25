import { expect, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

test("changes the case of the selected text from the Format menu and with Shift+F3", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("good news. see you");
	await page.keyboard.press("ControlOrMeta+a");
	const choose = async (name: string) => {
		await tool.getByRole("button", { name: "Format", exact: true }).click();
		await item(tool, "Change Case").click();
		await item(tool, name).click();
		await expect(pages(tool)).toBeFocused();
	};
	await choose("Sentence case.");
	await expect(pages(tool)).toContainText("Good news. See you");
	await choose("Capitalise Each Word");
	await expect(pages(tool)).toContainText("Good News. See You");
	await choose("tOGGLE cASE");
	await expect(pages(tool)).toContainText("gOOD nEWS. sEE yOU");
	await choose("UPPERCASE");
	await expect(pages(tool)).toContainText("GOOD NEWS. SEE YOU");
	await choose("lowercase");
	await expect(pages(tool)).toContainText("good news. see you");

	await page.keyboard.press("Shift+F3");
	await expect(pages(tool)).toContainText("Good News. See You");
	await page.keyboard.press("Shift+F3");
	await expect(pages(tool)).toContainText("GOOD NEWS. SEE YOU");
});
