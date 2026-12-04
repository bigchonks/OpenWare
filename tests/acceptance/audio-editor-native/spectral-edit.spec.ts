import { type Audio, componentDb, sameSamples } from "@openware/e2e/audio";
import {
	type App,
	applyEffect,
	button,
	choose,
	chooseFromTrackMenu,
	dialog,
	expect,
	exportAudio,
	fixtureAudio,
	importEach,
	selectAll,
	settle,
	test,
} from "./support.ts";

/** Imports chord.wav in Spectrogram view with all of it selected from `low` to `high` Hz. */
async function chordBand(app: App, low: number, high: number): Promise<void> {
	await importEach(app, "chord.wav");
	await chooseFromTrackMenu(app, "chord", ["Spectrogram"]);
	await selectAll(app);
	await choose(app, "View", "Toolbars", "Spectral Selection Toolbar");
	for (const [name, hz] of [
		["Low frequency", low],
		["High frequency", high],
	] as const) {
		await app.getByRole("textbox", { name }).fill(String(hz));
		await settle();
	}
}

/** How much a frequency's component changed from chord.wav to `audio`, in dB. */
async function componentChange(audio: Audio, hz: number): Promise<number> {
	return componentDb(audio, hz) - componentDb(await fixtureAudio("chord.wav"), hz);
}

test("audio.spectral-edit.delete", async ({ app }) => {
	await chordBand(app, 50, 200);
	await choose(app, "Effect", "Spectral Tools", "Spectral Delete");
	const audio = await exportAudio(app);
	expect(await componentChange(audio, 100), "the 100 Hz component's change").toBeLessThanOrEqual(
		-20,
	);
	expect(
		Math.abs(await componentChange(audio, 5000)),
		"the 5,000 Hz component's change",
	).toBeLessThan(1);
});

test("audio.spectral-edit.eq", async ({ app }) => {
	await chordBand(app, 50, 200);
	await applyEffect(app, ["Effect", "Spectral Tools", "Spectral Edit Parametric EQ"], {
		"Gain (dB)": -12,
	});
	const audio = await exportAudio(app);
	const low = await componentChange(audio, 100);
	expect(low, "the 100 Hz component's change").toBeLessThanOrEqual(-9);
	expect(low, "the 100 Hz component's change").toBeGreaterThanOrEqual(-15);
	expect(
		Math.abs(await componentChange(audio, 5000)),
		"the 5,000 Hz component's change",
	).toBeLessThan(1);
});

test("audio.spectral-edit.none", async ({ app }) => {
	await importEach(app, "chord.wav");
	await selectAll(app);
	await choose(app, "Effect", "Spectral Tools", "Spectral Edit Parametric EQ");
	const message = dialog(app, "Spectral Tools");
	await message.waitFor("visible");
	await expect.poll(() => message.text()).toMatch(/spectral selection/i);
	await button(message, "OK").click();
	await message.waitFor("detached");
	const [audio, original] = [await exportAudio(app), await fixtureAudio("chord.wav")];
	expect(audio.channels).toHaveLength(original.channels.length);
	expect(
		sameSamples(
			audio.channels[0] ?? new Float32Array(),
			original.channels[0] ?? new Float32Array(),
		),
		"the audio is unchanged",
	).toBe(true);
});
