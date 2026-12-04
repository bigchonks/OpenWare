import {
	type Audio,
	isSilent,
	lengthSeconds,
	peakDb,
	sameSamples,
	strongestFrequency,
} from "@openware/e2e/audio";
import { recordOutput } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	dialog,
	expect,
	expectNear,
	expectSpans,
	expectStatus,
	expectTracks,
	exportAudio,
	fixtureAudio,
	focusTool,
	importEach,
	input,
	openMenuPath,
	press,
	type Setting,
	setControls,
	settle,
	spans,
	TOLERANCE,
	test,
	trackButton,
	trackNames,
} from "./support.ts";

const HEAR_OTHERS = "Hear other tracks during recording";

/** Starts recording with `key`, stops with Space about a second after the key, and waits for Stopped. */
async function recordForASecond(app: App, key: string): Promise<void> {
	await focusTool(app);
	await input.press(key);
	const started = Date.now();
	await expectStatus(app, "Recording.");
	await settle(Math.max(0, started + 1000 - Date.now()));
	await input.press("Space");
	await expectStatus(app, "Stopped.");
}

/** Sets controls on the Recording page of Preferences and presses OK. */
async function setRecordingPreferences(app: App, settings: Record<string, Setting>): Promise<void> {
	await choose(app, "Edit", "Preferences");
	const window = dialog(app, "Preferences");
	await window
		.getByRole("tablist", { name: "Pages" })
		.getByRole("tab", { name: "Recording" })
		.click();
	const panel = window.getByRole("tabpanel", { name: "Recording" });
	await panel.waitFor("visible");
	await setControls(panel, settings);
	await button(window, "OK").click();
	await window.waitFor("detached");
}

/** Turns a switch in Transport > Transport Options on or off, leaving it as it is when it already is. */
async function setTransportOption(app: App, name: string, on: boolean): Promise<void> {
	const item = await openMenuPath(app, "Transport", "Transport Options", name);
	if ((await item.isChecked()) !== on) {
		await item.click();
	} else {
		await input.press("Escape");
		await input.press("Escape");
	}
	await settle();
}

/** Expects the tone track to hold its one clip with tone.wav's samples, exported alone by soloing it. */
async function expectToneUnchanged(app: App): Promise<void> {
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
	await trackButton(app, "tone", "Solo").click();
	const [audio, original] = [await exportAudio(app), await fixtureAudio("tone.wav")];
	const tone = original.channels[0] ?? new Float32Array();
	const exported = audio.channels[0] ?? new Float32Array();
	expect(sameSamples(exported.subarray(0, tone.length), tone), "tone matches tone.wav").toBe(true);
	expect(isSilent(audio, { start: lengthSeconds(original) }), "nothing follows tone").toBe(true);
}

/** Records about a second onto a new track and returns what Test Output played meanwhile. */
async function heardWhileRecording(app: App): Promise<Audio> {
	const output = await recordOutput();
	await recordForASecond(app, "Shift+R");
	await settle(500);
	return output.stop();
}

test("audio.record-options.naming", async ({ app }) => {
	await setRecordingPreferences(app, {
		"Custom Track Name": true,
		With: "Take",
		"Track Number": true,
	});
	await recordForASecond(app, "R");
	await expectTracks(app, ["Take_1"]);
});

test("audio.record-options.overdub", async ({ app }) => {
	await importEach(app, "gap.wav");
	await setTransportOption(app, HEAR_OTHERS, true);
	const first = await heardWhileRecording(app);
	expectNear(peakDb(first), -6.02, TOLERANCE.aboutLevel, "peak played during the first recording");
	expectNear(
		strongestFrequency(first, "whole") / 440,
		1,
		TOLERANCE.aboutFrequency,
		"frequency played during the first recording over 440 Hz",
	);
	await setTransportOption(app, HEAR_OTHERS, false);
	await press(app, "Home");
	const second = await heardWhileRecording(app);
	expect(isSilent(second), "Test Output is silent during the second recording").toBe(true);
});

test("audio.record-options.new-track", async ({ app }) => {
	await importEach(app, "tone.wav");
	await trackButton(app, "tone", "tone").click();
	await choose(app, "Audio Setup", "Recording Channels", "1 (Mono)");
	await setRecordingPreferences(app, { "Record on a new track": true });
	await recordForASecond(app, "R");
	await expect.poll(async () => (await trackNames(app)).length).toBe(2);
	const [first, added = ""] = await trackNames(app);
	expect(first, "the first track").toBe("tone");
	await expect.poll(async () => (await spans(app, added)).length).toBe(1);
	const [clip] = await spans(app, added);
	const length = (clip?.end ?? 0) - (clip?.start ?? 0);
	expect(length, "seconds recorded on the new track").toBeGreaterThanOrEqual(0.8);
	expect(length, "seconds recorded on the new track").toBeLessThanOrEqual(1.6);
	await expectToneUnchanged(app);
});
