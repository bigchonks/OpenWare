import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const saveAs = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Save As" });
const fileName = (tool: FrameLocator) => saveAs(tool).getByRole("textbox", { name: "File name" });
const saveButton = (tool: FrameLocator) =>
	saveAs(tool).getByRole("button", { name: "Save", exact: true });

test("asks where to save a new presentation, then saves there", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	const editor = tool.getByRole("region", { name: "Slide editor" });
	await editor.getByRole("group", { name: "Title 1" }).click();
	await page.keyboard.type("Launch plan");
	await page.keyboard.press("Control+s");
	await expect(fileName(tool)).toHaveValue("Launch plan");
	await expect(fileName(tool)).toBeFocused();
	const type = saveAs(tool).getByRole("combobox", { name: "Save as type" });
	await expect(type.locator("option:checked")).toHaveText("PowerPoint Presentation (*.pptx)");

	await fileName(tool).fill("Q1/Q2");
	await saveButton(tool).click();
	await expect(saveAs(tool).getByRole("alert")).toContainText("Type a file name");

	await fileName(tool).fill("Launch");
	await type.selectOption({ label: "PowerPoint Show (*.ppsx)" });
	const first = page.waitForEvent("download");
	await fileName(tool).press("Enter");
	expect((await first).suggestedFilename()).toBe("Launch.ppsx");
	await expect(saveAs(tool)).toBeHidden();

	const second = page.waitForEvent("download");
	const quickAccess = tool.getByRole("toolbar", { name: "Quick Access" });
	await quickAccess.getByRole("button", { name: "Save", exact: true }).click();
	expect((await second).suggestedFilename()).toBe("Launch.ppsx");

	await page.keyboard.press("F12");
	await expect(fileName(tool)).toHaveValue("Launch");
	await expect(type.locator("option:checked")).toHaveText("PowerPoint Show (*.ppsx)");
});

test("saves an opened file under another name", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	const menu = () => tool.getByRole("button", { name: "File", exact: true }).click();
	const chooser = page.waitForEvent("filechooser");
	await menu();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 1 of 3");

	await menu();
	await tool.getByRole("menuitem", { name: "Save As", exact: true }).click();
	await expect(fileName(tool)).toHaveValue("deck");
	await page.keyboard.press("Escape");
	await expect(saveAs(tool)).toBeHidden();

	await page.keyboard.press("F12");
	await fileName(tool).fill("talk");
	const download = page.waitForEvent("download");
	await saveButton(tool).click();
	expect((await download).suggestedFilename()).toBe("talk.pptx");
});

test("saves a new presentation before another takes its place", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await tool.getByRole("button", { name: "New Slide", exact: true }).click();
	const startNew = async () => {
		await tool.getByRole("button", { name: "File", exact: true }).click();
		await tool.getByRole("menuitem", { name: "New", exact: true }).click();
		const question = tool.getByRole("dialog", { name: "Save changes?" });
		await question.getByRole("button", { name: "Save", exact: true }).click();
	};
	const status = tool.getByRole("status", { name: "Status" });
	await startNew();
	await saveAs(tool).getByRole("button", { name: "Cancel" }).click();
	await expect(status).toHaveText("Slide 2 of 2");

	await startNew();
	const download = page.waitForEvent("download");
	await saveButton(tool).click();
	expect((await download).suggestedFilename()).toBe("Presentation1.pptx");
	await expect(status).toHaveText("Slide 1 of 1");
});
