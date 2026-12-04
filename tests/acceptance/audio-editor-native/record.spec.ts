import { isSilent, lengthSeconds, sameSamples, strongestFrequency } from "@openware/e2e/audio";
import {
	type App,
	choose,
	clickAt,
	expect,
	expectNear,
	expectSelection,
	expectSpans,
	expectStatus,
	expectTracks,
	exportAudio,
	fixtureAudio,
	focusTool,
	importEach,
	input,
	type Span,
	settle,
	spans,
	TOLERANCE,
	test,
	trackButton,
	trackNames,
	typeTime,
} from "./support.ts";

/** The range of lengths, in seconds, that "about one second" of recording allows. */
const ABOUT_ONE_SECOND = [0.8, 1.6] as const;

/** Presses a key in the main window, which a previous step gave the focus, and returns when. */
async function pressAt(key: string): Promise<number> {
	await input.press(key);
	return Date.now();
}

/** Waits until `ms` milliseconds have passed since `since`. */
const until = (since: number, ms: number) => settle(Math.max(0, since + ms - Date.now()));

/** Starts recording with `key`, stops with Space about a second after the key, and waits for Stopped. */
async function recordForASecond(app: App, key: string): Promise<void> {
	await focusTool(app);
	const started = await pressAt(key);
	await expectStatus(app, "Recording.");
	await until(started, 1000);
	await input.press("Space");
	await expectStatus(app, "Stopped.");
}

/** Waits for a track to hold `count` clips and returns them in time order. */
async function clipsOf(app: App, trackName: string, count: number): Promise<Span[]> {
	await expect.poll(async () => (await spans(app, trackName)).length).toBe(count);
	return spans(app, trackName);
}

/** Expects a recorded clip's length to fall in a range of seconds. */
function expectLength(
	clip: Span | undefined,
	[shortest, longest]: readonly [number, number],
): void {
	const length = (clip?.end ?? 0) - (clip?.start ?? 0);
	expect(length, "seconds recorded").toBeGreaterThanOrEqual(shortest);
	expect(length, "seconds recorded").toBeLessThanOrEqual(longest);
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

test("audio.record.new", async ({ app }) => {
	await recordForASecond(app, "R");
	await expectTracks(app, ["Audio 1"]);
	const [clip] = await clipsOf(app, "Audio 1", 1);
	expect(clip?.start, "the clip's start").toBe(0);
	expectLength(clip, ABOUT_ONE_SECOND);
	const audio = await exportAudio(app);
	expect(audio.channels, "the recorded track's channels").toHaveLength(2);
	expectNear(
		strongestFrequency(audio, "middle half") / 440,
		1,
		TOLERANCE.aboutFrequency,
		"middle-half frequency over 440 Hz",
	);
});

test("audio.record.append", async ({ app }) => {
	await importEach(app, "gap.wav");
	await choose(app, "Audio Setup", "Recording Channels", "1 (Mono)");
	await clickAt(app, { track: "gap", at: 2.9 });
	await typeTime(app, "Selection end", 3);
	await typeTime(app, "Selection start", 3);
	await expectSelection(app, 3, 3);
	await recordForASecond(app, "R");
	const [first, added] = await clipsOf(app, "gap", 2);
	expect(first, "gap's own clip").toEqual({ name: "gap", start: 0, end: 3 });
	expect(added?.start, "the new clip's start").toBe(3);
	expectLength(added, ABOUT_ONE_SECOND);
	await expectTracks(app, ["gap"]);
});

test("audio.record.new-track", async ({ app }) => {
	await importEach(app, "tone.wav");
	await trackButton(app, "tone", "tone").click();
	await choose(app, "Audio Setup", "Recording Channels", "1 (Mono)");
	await recordForASecond(app, "Shift+R");
	await expectTracks(app, ["tone", "Audio 1"]);
	const [clip] = await clipsOf(app, "Audio 1", 1);
	expect(clip?.start, "the recording's start").toBe(0);
	expectLength(clip, ABOUT_ONE_SECOND);
	await expectToneUnchanged(app);
});

test("audio.record.pause", async ({ app }) => {
	await focusTool(app);
	const started = await pressAt("R");
	await expectStatus(app, "Recording.");
	await until(started, 500);
	const paused = await pressAt("P");
	await expectStatus(app, "Paused.");
	await until(paused, 1000);
	const resumed = await pressAt("P");
	await expectStatus(app, "Recording.");
	await until(resumed, 500);
	await input.press("Space");
	await expectStatus(app, "Stopped.");
	await expect.poll(async () => (await trackNames(app)).length).toBe(1);
	const [name = ""] = await trackNames(app);
	const [clip] = await clipsOf(app, name, 1);
	expectLength(clip, [0.8, 1.4]);
});
