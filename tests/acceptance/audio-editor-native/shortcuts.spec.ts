import { rmsDb } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	dialog,
	expect,
	expectNear,
	exportAudio,
	importEach,
	press,
	selectAll,
	TOLERANCE,
	test,
} from "./support.ts";

/** Opens Edit > Preferences on the Shortcuts page and returns the dialog and the page's panel. */
async function openShortcuts(app: App): Promise<{ window: NativeLocator; panel: NativeLocator }> {
	await choose(app, "Edit", "Preferences");
	const window = dialog(app, "Preferences");
	await window
		.getByRole("tablist", { name: "Pages" })
		.getByRole("tab", { name: "Shortcuts" })
		.click();
	const panel = window.getByRole("tabpanel", { name: "Shortcuts" });
	await panel.waitFor("visible");
	return { window, panel };
}

async function pressOk(window: NativeLocator): Promise<void> {
	await button(window, "OK").click();
	await window.waitFor("hidden");
}

function commands(panel: NativeLocator): NativeLocator {
	return panel.getByRole("listbox", { name: "Commands" });
}

/** A command in the Commands list by its option name, such as "Edit > Cut, Ctrl+X" or "Edit > Cut". */
function command(panel: NativeLocator, name: string): NativeLocator {
	return commands(panel).getByRole("option", { name });
}

/** Types into Search, which filters the list as typed, without pressing Enter. */
async function search(panel: NativeLocator, text: string): Promise<void> {
	await panel.getByRole("textbox", { name: "Search" }).fill(text, "");
}

/** Searches the Commands list for `name` and chooses that command, whatever its key. */
async function chooseCommand(panel: NativeLocator, name: string): Promise<void> {
	await search(panel, name);
	await commands(panel)
		.getByRole("option", { name: new RegExp(`(^| > )${name}(, .+)?$`) })
		.first()
		.click();
}

async function setShortcut(panel: NativeLocator, name: string, keys: string): Promise<void> {
	await chooseCommand(panel, name);
	await panel.getByRole("textbox", { name: "Shortcut" }).press(keys);
	await button(panel, "Set").click();
}

/** Gives Fade In the shortcut Ctrl+X and confirms moving it from Cut. */
async function moveCutKeyToFadeIn(app: App, panel: NativeLocator): Promise<void> {
	await setShortcut(panel, "Fade In", "ControlOrMeta+X");
	const question = dialog(app, "Shortcut in use");
	await button(question, "OK").click();
	await question.waitFor("hidden");
}

/** Expects the Commands list to show `listed`, and not `absent` when given, when searched for `text`. */
async function expectListed(
	panel: NativeLocator,
	text: string,
	{ listed, absent }: { listed: string; absent?: string },
): Promise<void> {
	await search(panel, text);
	await expect.poll(() => command(panel, listed).first().isVisible()).toBe(true);
	if (absent !== undefined) await expect.poll(() => command(panel, absent).count()).toBe(0);
}

test("audio.shortcuts.set", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	const { window, panel } = await openShortcuts(app);
	await setShortcut(panel, "Fade In", "ControlOrMeta+Alt+F");
	await pressOk(window);
	await press(app, "ControlOrMeta+Alt+F");
	const audio = await exportAudio(app);
	expect(audio.channels[0]?.[0]).toBe(0);
	expectNear(rmsDb(audio, "first 10 %"), -33.8, TOLERANCE.aboutLevel, "first 10 % RMS");
	expectNear(rmsDb(audio, "last 10 %"), -9.5, TOLERANCE.aboutLevel, "last 10 % RMS");
});

test("audio.shortcuts.conflict", async ({ app }) => {
	const { panel } = await openShortcuts(app);
	await moveCutKeyToFadeIn(app, panel);
	await expectListed(panel, "Fade In", { listed: "Effect > Fading > Fade In, Ctrl+X" });
	await expectListed(panel, "Cut", { listed: "Edit > Cut", absent: "Edit > Cut, Ctrl+X" });
});

test("audio.shortcuts.defaults", async ({ app }) => {
	const given = await openShortcuts(app);
	await moveCutKeyToFadeIn(app, given.panel);
	await pressOk(given.window);

	const { window, panel } = await openShortcuts(app);
	await button(panel, "Defaults").click();
	await pressOk(window);

	const after = await openShortcuts(app);
	await expectListed(after.panel, "Cut", { listed: "Edit > Cut, Ctrl+X" });
	await expectListed(after.panel, "Fade In", {
		listed: "Effect > Fading > Fade In",
		absent: "Effect > Fading > Fade In, Ctrl+X",
	});
});
