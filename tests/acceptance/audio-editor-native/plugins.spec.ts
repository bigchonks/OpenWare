import { cp } from "node:fs/promises";
import { join } from "node:path";
import { peakDb } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	dialog,
	expect,
	expectNear,
	exportAudio,
	fixturePath,
	importEach,
	input,
	menuItem,
	PROJECT,
	selectAll,
	setControl,
	settle,
	TOLERANCE,
	test,
	trackButton,
} from "./support.ts";

const PLUGIN = "Simple Amplifier";
/** The plug-in's Gain control, whose label may carry its unit. */
const GAIN = /^Gain( \(dB\))?$/;
/** Effect menu items that run a command rather than open a submenu. */
const COMMANDS = /^(Plugin Manager|Add Realtime Effects|Repeat .*)$/;

/** Puts eg-amp.lv2 in ~/.lv2, opens the app again so its start-up scan finds it, runs `steps` and ends it. */
async function withPlugin(app: App, steps: (again: App) => Promise<void>): Promise<void> {
	const bundle = fixturePath(PROJECT, "eg-amp.lv2");
	await cp(bundle, join(app.home, ".lv2", "eg-amp.lv2"), { recursive: true });
	await app.kill();
	const again = await app.reopen();
	try {
		await steps(again);
	} finally {
		await again.kill();
	}
}

/**
 * Opens a menu with `open` and looks for the item `name` in it, then in each of its submenus, as a
 * plug-in sits under its category. Returns the item with its menu open, or undefined.
 */
async function findInMenu(
	app: App,
	open: () => Promise<void>,
	name: string,
): Promise<NativeLocator | undefined> {
	await open();
	await settle();
	const item = menuItem(app, name);
	if ((await item.count()) > 0) return item;
	const submenus = (await app.getByRole("menuitem").names()).filter((each) => !COMMANDS.test(each));
	for (const submenu of submenus) {
		if ((await menuItem(app, submenu).count()) === 0) await open();
		await menuItem(app, submenu).click();
		await settle();
		if ((await item.count()) > 0) return item;
	}
	await input.press("Escape");
	await input.press("Escape");
	return undefined;
}

const openEffectMenu = (app: App) => () => button(app, "Effect").click();

/** Chooses Simple Amplifier from a menu that `open` opens, sets Gain to -6 dB and presses Apply. */
async function applyAmplifier(app: App, open: () => Promise<void>): Promise<void> {
	const item = await findInMenu(app, open, PLUGIN);
	if (item === undefined) throw new Error(`${PLUGIN} is not in the menu`);
	await item.click();
	const window = dialog(app, PLUGIN);
	await window.waitFor("visible");
	await window.getByRole("spinbutton", { name: GAIN }).first().fill("-6", "Tab");
	await settle();
	await button(window, "Apply").click();
	await window.waitFor("detached");
}

/** Checks or unchecks Simple Amplifier in the Plugin Manager and presses OK. */
async function setPluginEnabled(app: App, enabled: boolean): Promise<void> {
	await choose(app, "Effect", "Plugin Manager");
	const window = dialog(app, "Plugin Manager");
	await window.waitFor("visible");
	await setControl(window, "Search", PLUGIN);
	await window.getByRole("checkbox", { name: PLUGIN }).setChecked(enabled);
	await button(window, "OK").click();
	await window.waitFor("detached");
}

test("audio.plugins.apply", ({ app }) =>
	withPlugin(app, async (again) => {
		await importEach(again, "tone.wav");
		await selectAll(again);
		await applyAmplifier(again, openEffectMenu(again));
		expectNear(peakDb(await exportAudio(again)), -12.04, TOLERANCE.level, "the peak");
	}));

test("audio.plugins.disable", ({ app }) =>
	withPlugin(app, async (again) => {
		await setPluginEnabled(again, false);
		const hidden = await findInMenu(again, openEffectMenu(again), PLUGIN);
		expect(hidden === undefined, `the Effect menu lists ${PLUGIN} while disabled`).toBe(true);
		await setPluginEnabled(again, true);
		const back = await findInMenu(again, openEffectMenu(again), PLUGIN);
		expect(back !== undefined, `the Effect menu lists ${PLUGIN} once enabled`).toBe(true);
	}));

test("audio.plugins.realtime", ({ app }) =>
	withPlugin(app, async (again) => {
		await importEach(again, "tone.wav");
		await trackButton(again, "tone", "Effects").click();
		const panel = again.getByRole("region", { name: "Realtime effects" });
		await panel.waitFor("visible");
		await applyAmplifier(again, () => button(panel, "Add effect").click());
		await panel.getByRole("group", { name: PLUGIN }).waitFor("attached");
		expectNear(peakDb(await exportAudio(again)), -12.04, TOLERANCE.level, "the peak");
	}));
