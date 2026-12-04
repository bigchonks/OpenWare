import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	dialog,
	expect,
	importEach,
	input,
	menuItem,
	setControl,
	settle,
	test,
	track,
	trackButton,
} from "./support.ts";

/** Whether the object that `locator` finds holds the keyboard focus. */
async function hasFocus(locator: NativeLocator): Promise<boolean> {
	return (await locator.states()).has("focused");
}

/** Gives a track's group the keyboard focus. */
async function focusTrack(app: App, name: string): Promise<void> {
	await track(app, name).focus();
	await expect.poll(() => hasFocus(track(app, name)), `${name} has the focus`).toBe(true);
}

/** Presses keys where the keyboard focus is, without moving it first. */
async function keys(...names: string[]): Promise<void> {
	for (const name of names) {
		await input.press(name);
		await settle(150);
	}
}

async function expectSelected(app: App, name: string, selected: boolean): Promise<void> {
	await expect.poll(() => trackButton(app, name, name).isPressed()).toBe(selected);
}

test("audio.track-focus.move", async ({ app }) => {
	await importEach(app, "tone.wav", "stereo.wav", "gap.wav");
	await focusTrack(app, "tone");
	await keys("ArrowDown", "ArrowDown", "Enter");
	await expect.poll(() => hasFocus(track(app, "gap")), "gap has the focus").toBe(true);
	await expectSelected(app, "gap", true);
	await expectSelected(app, "tone", false);
	await expectSelected(app, "stereo", false);
});

test("audio.track-focus.select", async ({ app }) => {
	await importEach(app, "tone.wav", "stereo.wav", "gap.wav");
	await focusTrack(app, "tone");
	await keys("Shift+ArrowDown");
	await expect.poll(() => hasFocus(track(app, "stereo")), "stereo has the focus").toBe(true);
	await expectSelected(app, "tone", true);
	await expectSelected(app, "stereo", true);
	await expectSelected(app, "gap", false);
});

test("audio.track-focus.mute-solo", async ({ app }) => {
	await importEach(app, "tone.wav", "gap.wav");
	await focusTrack(app, "gap");
	await keys("Shift+U", "Shift+S");
	await expect.poll(() => trackButton(app, "gap", "Mute").isPressed()).toBe(true);
	await expect.poll(() => trackButton(app, "gap", "Solo").isPressed()).toBe(true);
});

test("audio.track-focus.gain", async ({ app }) => {
	await importEach(app, "tone.wav");
	await focusTrack(app, "tone");
	await keys("Shift+G");
	const window = dialog(app, "Gain");
	await window.waitFor("visible");
	await setControl(window, "Gain (dB)", -6);
	await button(window, "OK").click();
	await window.waitFor("hidden");
	const gain = track(app, "tone").getByRole("slider", { name: "Gain" });
	await expect.poll(() => gain.value(), "the Gain slider in dB").toBeCloseTo(-6, 1);
});

test("audio.track-focus.menu", async ({ app }) => {
	await importEach(app, "tone.wav");
	await focusTrack(app, "tone");
	await keys("Shift+M");
	const rename = menuItem(app, "Rename Track");
	await rename.waitFor("visible");
	await expect.poll(() => hasFocus(rename), "Rename Track has the focus").toBe(true);
});
