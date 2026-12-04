import type { Box, NativeLocator } from "@openware/e2e/native";
import { button, choose, dialog, expect, importEach, menuItem, test } from "./support.ts";

const EXTRA_SUBMENUS = [
	"Transport",
	"Tools",
	"Mixer",
	"Edit",
	"Device",
	"Play-at-Speed",
	"Seek",
	"Selection",
	"Focus",
	"Cursor",
	"Track",
	"Export",
];

async function box(locator: NativeLocator): Promise<Box> {
	await locator.waitFor("visible");
	return locator.boundingBox();
}

test("audio.extra-menu.show", async ({ app }) => {
	await button(app, "Help").waitFor("visible");
	expect(await button(app, "Extra").isVisible()).toBe(false);
	await choose(app, "View", "Extra Menus");
	const tools = await box(button(app, "Tools"));
	const extra = await box(button(app, "Extra"));
	const help = await box(button(app, "Help"));
	expect(extra.x).toBeGreaterThan(tools.x);
	expect(extra.x).toBeLessThan(help.x);

	await button(app, "Extra").click();
	let previous = Number.NEGATIVE_INFINITY;
	for (const name of EXTRA_SUBMENUS) {
		const { y } = await box(menuItem(app, name));
		expect(y, `${name} comes after the item before it`).toBeGreaterThan(previous);
		previous = y;
	}
});

test("audio.extra-menu.export", async ({ app }) => {
	await importEach(app, "tone.wav");
	await choose(app, "View", "Extra Menus");
	await choose(app, "Extra", "Export", "Export as FLAC");
	const window = dialog(app, "Export Audio");
	await window.waitFor("visible");
	const format = window.getByRole("combobox", { name: "Format" });
	await expect.poll(() => format.text()).toBe("FLAC Files");
});
