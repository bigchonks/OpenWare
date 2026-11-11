import {
	type App,
	audioPosition,
	expect,
	expectNear,
	expectSelection,
	focusTool,
	importEach,
	input,
	press,
	selectTime,
	settle,
	statusText,
	test,
} from "./support.ts";

// How far a jump timed against the clock while playing may differ from the seek time.
const PLAYBACK_TIMING = 0.1;
const QUICK = { intervals: [50], timeout: 10_000 };

/** Reads the audio position until playback stops, keeping the positions read while playing. */
async function positionsUntilStopped(app: App): Promise<number[]> {
	const positions: number[] = [];
	await expect
		.poll(
			async () => {
				const position = await audioPosition(app);
				const playing = (await statusText(app)).includes("Playing.");
				if (playing) positions.push(position);
				return playing;
			},
			{ ...QUICK, message: "playback stops" },
		)
		.toBe(false);
	return positions;
}

/** The audio position, with the clock time in seconds halfway through reading it. */
async function timedPosition(app: App): Promise<{ at: number; time: number }> {
	const before = Date.now();
	const at = await audioPosition(app);
	return { at, time: (before + Date.now()) / 2000 };
}

test("audio.play-around.cut-preview", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectTime(app, { track: "gap", start: 1, end: 1.5 });
	await focusTool(app);
	const started = Date.now();
	await input.press("c");
	await expect.poll(() => statusText(app), QUICK).toContain("Playing.");
	const positions = await positionsUntilStopped(app);
	const seconds = (Date.now() - started) / 1000;
	expect(
		positions.some((at) => at < 1),
		"played before the selection",
	).toBe(true);
	expect(
		positions.some((at) => at >= 1.5),
		"played after the selection",
	).toBe(true);
	expect(
		positions.filter((at) => at > 1.01 && at < 1.49),
		"positions inside the selection",
	).toEqual([]);
	expect(seconds, "seconds until playback stopped").toBeGreaterThanOrEqual(1.7);
	expect(seconds, "seconds until playback stopped").toBeLessThanOrEqual(2.6);
	await expectSelection(app, 1, 1.5);
});

test("audio.play-around.seek", async ({ app }) => {
	await importEach(app, "gap.wav");
	await press(app, "Space");
	await expect.poll(() => statusText(app), QUICK).toContain("Playing.");
	await settle(250);
	const before = await timedPosition(app);
	await input.press("ArrowRight");
	let jump = 0;
	await expect
		.poll(async () => {
			const now = await timedPosition(app);
			jump = now.at - before.at - (now.time - before.time);
			return jump;
		}, QUICK)
		.toBeGreaterThan(0.5);
	expectNear(jump, 1, PLAYBACK_TIMING, "the jump in seconds");
});
