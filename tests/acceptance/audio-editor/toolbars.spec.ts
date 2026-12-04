import { expect, test } from "@openware/e2e";
import type { Locator, Page } from "@playwright/test";
import { button, choose, openEditor, type Tool } from "./support.ts";

function toolbar(tool: Tool, name: string): Locator {
	return tool.getByRole("toolbar", { name, exact: true });
}

/** Loads the tool's page again, as a reload does, and returns its new frame. */
const reload = (page: Page): Promise<Tool> => openEditor(page);

test("audio.toolbars.show", async ({ page }) => {
	const tool = await openEditor(page);
	await expect(toolbar(tool, "Cut/Copy/Paste")).toBeHidden();
	await choose(tool, "View", "Toolbars", "Cut/Copy/Paste Toolbar");
	const shown = toolbar(tool, "Cut/Copy/Paste");
	await expect(shown).toBeVisible();
	for (const name of ["Cut", "Copy", "Paste", "Delete"]) {
		await expect(button(shown, name)).toBeVisible();
	}
});

test("audio.toolbars.reset", async ({ page }) => {
	const before = await openEditor(page);
	await choose(before, "View", "Toolbars", "Edit Toolbar");
	await expect(toolbar(before, "Edit")).toBeHidden();
	await choose(before, "View", "Toolbars", "Cut/Copy/Paste Toolbar");
	await expect(toolbar(before, "Cut/Copy/Paste")).toBeVisible();

	const tool = await reload(page);
	await expect(toolbar(tool, "Transport")).toBeVisible();
	await expect(toolbar(tool, "Edit")).toBeHidden();
	await expect(toolbar(tool, "Cut/Copy/Paste")).toBeVisible();
	await choose(tool, "View", "Toolbars", "Reset Toolbars");
	await expect(toolbar(tool, "Edit")).toBeVisible();
	await expect(toolbar(tool, "Cut/Copy/Paste")).toBeHidden();
});
