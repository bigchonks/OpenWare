import { lengthSeconds, peakDb, sameSamples, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	clickAt,
	expect,
	expectNear,
	expectSpans,
	expectTracks,
	exportAudio,
	fixtureAudio,
	importEach,
	press,
	selectTime,
	settle,
	TOLERANCE,
	test,
	trackButton,
	visibleRange,
} from "./support.ts";

test("audio.edit.delete-middle", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0.25, end: 0.75 });
	await press(app, "ControlOrMeta+K");
	await expectSpans(app, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	expectNear(lengthSeconds(await exportAudio(app)), 0.5, TOLERANCE.length, "length");
});

test("audio.edit.cut", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0, end: 0.5 });
	await press(app, "ControlOrMeta+X");
	await clickAt(app, { track: "tone", at: 0.5 });
	const [from, to] = await visibleRange(app);
	await press(app, "ControlOrMeta+V");
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
	const tone = await fixtureAudio("tone.wav");
	const half = Math.round(0.5 * tone.sampleRate);
	// The paste lands where the mouse clicked, so compare up to 1 % of the visible range before it.
	const compared = Math.round((0.5 - (to - from) / 100) * tone.sampleRate);
	const first = (audio.channels[0] ?? new Float32Array()).subarray(0, compared);
	const second = (tone.channels[0] ?? new Float32Array()).subarray(half, half + compared);
	expect(sameSamples(first, second), "the first half matches tone.wav's second half").toBe(true);
});

test("audio.edit.paste-middle", async ({ app }) => {
	await importEach(app, "tone.wav");
	await press(app, "ControlOrMeta+A", "ControlOrMeta+C");
	await clickAt(app, { track: "tone", at: 0.5 });
	await press(app, "ControlOrMeta+V");
	await expectSpans(app, "tone", ["tone, 0.000 to 2.000 s"]);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 2, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});

test("audio.edit.nothing-selected", async ({ app }) => {
	await importEach(app, "tone.wav");
	await press(app, "ControlOrMeta+X");
	await settle(500);
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
	expect(await app.getByRole("alert").count(), "alerts").toBe(0);
	expect(await app.getByRole("dialog").count(), "dialogs").toBe(0);
});

test("audio.edit.duplicate", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0.25, end: 0.75 });
	await press(app, "ControlOrMeta+D");
	await expectTracks(app, ["tone", "tone"]);
	await expectSpans(app, "tone", ["tone, 0.250 to 0.750 s"], 1);
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"], 0);
});

test("audio.edit.delete-key", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0, end: 0.5 });
	// Delete answers in the track area, so the key goes to the track's name button there.
	await trackButton(app, "tone", "tone").press("Delete");
	expectNear(lengthSeconds(await exportAudio(app)), 0.5, TOLERANCE.length, "length");
});
