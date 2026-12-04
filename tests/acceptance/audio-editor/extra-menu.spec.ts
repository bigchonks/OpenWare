import { expect, test } from "@openware/e2e";
import type { Locator } from "@playwright/test";
import { button, choose, dialog, menuItem, openEditor, openWith } from "./support.ts";

const EXTRA_SUBMENUS = [
	"Transport",
	"Tools",
	"Mixer",
	"Edit",
	"Play-at-Speed",
	"Seek",
	"Selection",
	"Focus",
	"Cursor",
	"Track",
	"Export",
];

async function box(locator: Locator): Promise<{ x: number; y: number }> {
	await expect(locator).toBeVisible();
	const found = await locator.boundingBox();
	if (found === null) throw new Error("the control has no box on screen");
	return found;
}

/** The text of a combobox's chosen option, whether a native select or a custom one. */
async function chosenOption(combobox: Locator): Promise<string> {
	return combobox.evaluate((element) => {
		if (element.tagName === "SELECT") {
			return (element as HTMLSelectElement).selectedOptions[0]?.textContent?.trim() ?? "";
		}
		const value = (element as HTMLInputElement).value;
		return (typeof value === "string" && value !== "" ? value : element.textContent)?.trim() ?? "";
	});
}

test("audio.extra-menu.show", async ({ page }) => {
	const tool = await openEditor(page);
	await expect(button(tool, "Extra")).toBeHidden();
	await choose(tool, "View", "Extra Menus");
	const tools = await box(button(tool, "Tools"));
	const extra = await box(button(tool, "Extra"));
	const help = await box(button(tool, "Help"));
	expect(extra.x).toBeGreaterThan(tools.x);
	expect(extra.x).toBeLessThan(help.x);

	await button(tool, "Extra").click();
	let previous = Number.NEGATIVE_INFINITY;
	for (const name of EXTRA_SUBMENUS) {
		const { y } = await box(menuItem(tool, name));
		expect(y, `${name} comes after the item before it`).toBeGreaterThan(previous);
		previous = y;
	}
});

test("audio.extra-menu.export", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await choose(tool, "View", "Extra Menus");
	await choose(tool, "Extra", "Export", "Export as FLAC");
	const window = dialog(tool, "Export Audio");
	await expect(window).toBeVisible();
	const format = window.getByRole("combobox", { name: "Format", exact: true });
	await expect.poll(() => chosenOption(format)).toBe("FLAC Files");
});
