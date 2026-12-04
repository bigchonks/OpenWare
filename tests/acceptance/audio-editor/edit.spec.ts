import { expect, test } from "@openware/e2e";
import { lengthSeconds, peakDb, sameSamples, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	clickAt,
	expectNear,
	expectSpans,
	expectTracks,
	exportAudio,
	fixtureAudio,
	openWith,
	press,
	selectTime,
	TOLERANCE,
	trackButton,
	visibleRange,
} from "./support.ts";

test("audio.edit.delete-middle", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0.25, end: 0.75 });
	await press(page, tool, "ControlOrMeta+k");
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	expectNear(lengthSeconds(await exportAudio(page, tool)), 0.5, TOLERANCE.length, "length");
});

test("audio.edit.cut", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0, end: 0.5 });
	await press(page, tool, "ControlOrMeta+x");
	await clickAt(page, tool, { track: "tone", at: 0.5 });
	const [from, to] = await visibleRange(tool);
	await press(page, tool, "ControlOrMeta+v");
	const audio = await exportAudio(page, tool);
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

test("audio.edit.paste-middle", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await press(page, tool, "ControlOrMeta+a", "ControlOrMeta+c");
	await clickAt(page, tool, { track: "tone", at: 0.5 });
	await press(page, tool, "ControlOrMeta+v");
	await expectSpans(tool, "tone", ["tone, 0.000 to 2.000 s"]);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 2, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});

test("audio.edit.nothing-selected", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await press(page, tool, "ControlOrMeta+x");
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"]);
	await expect(tool.getByRole("alert")).toHaveCount(0);
	await expect(tool.getByRole("dialog")).toHaveCount(0);
});

test("audio.edit.duplicate", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0.25, end: 0.75 });
	await press(page, tool, "ControlOrMeta+d");
	await expectTracks(tool, ["tone", "tone"]);
	await expectSpans(tool, "tone", ["tone, 0.250 to 0.750 s"], 1);
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"], 0);
});

test("audio.edit.delete-key", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0, end: 0.5 });
	// Delete answers in the track area, so the key goes to the track's name button there.
	await trackButton(tool, "tone", "tone").press("Delete");
	expectNear(lengthSeconds(await exportAudio(page, tool)), 0.5, TOLERANCE.length, "length");
});
