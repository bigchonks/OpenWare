import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	dialog,
	expect,
	expectNear,
	expectSelection,
	expectTracks,
	exportAudio,
	importEach,
	press,
	setControl,
	setCursor,
	TOLERANCE,
	test,
} from "./support.ts";

/** Opens Edit > Preferences on the page `name` and returns the dialog and the page's panel. */
async function openPreferences(
	app: App,
	name: string,
): Promise<{ window: NativeLocator; panel: NativeLocator }> {
	await choose(app, "Edit", "Preferences");
	const window = dialog(app, "Preferences");
	await window.getByRole("tablist", { name: "Pages" }).getByRole("tab", { name }).click();
	const panel = window.getByRole("tabpanel", { name });
	await panel.waitFor("visible");
	return { window, panel };
}

async function pressOk(window: NativeLocator): Promise<void> {
	await button(window, "OK").click();
	await window.waitFor("hidden");
}

async function setTrackName(app: App, name: string): Promise<void> {
	const { window, panel } = await openPreferences(app, "Tracks");
	await setControl(panel, "Default audio track name", name);
	await pressOk(window);
}

test("audio.preferences.track-name", async ({ app }) => {
	await setTrackName(app, "Voice");
	await choose(app, "Tracks", "Add New", "Mono Track");
	await expectTracks(app, ["Voice 1"]);
});

test("audio.preferences.seek", async ({ app }) => {
	await importEach(app, "gap.wav");
	await setCursor(app, { track: "gap", at: 0 });
	const { window, panel } = await openPreferences(app, "Playback");
	await setControl(panel, "Short seek period", 2);
	await pressOk(window);
	await press(app, ".");
	await expectSelection(app, 2, 2);
});

test("audio.preferences.kept", async ({ app }) => {
	await setTrackName(app, "Voice");
	await app.close();
	const again = await app.reopen();
	const { window, panel } = await openPreferences(again, "Tracks");
	const field = panel.getByRole("textbox", { name: "Default audio track name" });
	await expect.poll(() => field.text()).toBe("Voice");
	await field.fill("Lead", "Tab");
	await button(window, "Cancel").click();
	await window.waitFor("hidden");
	await choose(again, "Tracks", "Add New", "Mono Track");
	await expectTracks(again, ["Voice 1"]);
	await again.kill();
});

test("audio.preferences.rate", async ({ app }) => {
	await importEach(app, "tone.wav");
	const { window, panel } = await openPreferences(app, "Audio Settings");
	await setControl(panel, "Project sample rate", "48000 Hz");
	await pressOk(window);
	const audio = await exportAudio(app);
	expect(audio.sampleRate).toBe(48000);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
});
