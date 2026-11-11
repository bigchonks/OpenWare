import {
	type App,
	audioPosition,
	choose,
	clickAt,
	expect,
	expectSelection,
	expectVisibleRange,
	focusTool,
	importEach,
	input,
	settle,
	test,
	typeTime,
	visibleRange,
} from "./support.ts";

/** Imports gap.wav and zooms in until the Timeline reads 0.000 to 0.750 s. */
async function zoomedGap(app: App): Promise<void> {
	await importEach(app, "gap.wav");
	for (let i = 0; i < 2; i++) await choose(app, "View", "Zoom", "Zoom In");
	await expectVisibleRange(app, 0, 0.75);
}

/** Presses Space with the focus in the main window, then waits `ms`. */
async function playFor(app: App, ms: number): Promise<void> {
	await focusTool(app);
	await input.press("Space");
	await settle(ms);
}

test("audio.play-view.follow", async ({ app }) => {
	await zoomedGap(app);
	await playFor(app, 1500);
	const [start] = await visibleRange(app);
	expect(start, "the Timeline's start").toBeGreaterThan(0.5);
});

test("audio.play-view.continuous", async ({ app }) => {
	await zoomedGap(app);
	await choose(app, "Transport", "Transport Options", "Continuous scrolling");
	await playFor(app, 1000);
	const [position, [start, end]] = await Promise.all([audioPosition(app), visibleRange(app)]);
	expect(
		Math.abs(position - (start + end) / 2),
		`distance of ${position} s from the middle of ${start} to ${end} s`,
	).toBeLessThanOrEqual((end - start) / 10);
});

test("audio.play-view.skip", async ({ app }) => {
	await zoomedGap(app);
	await clickAt(app, { track: "gap", at: 0.5 });
	await typeTime(app, "Selection start", 2);
	await typeTime(app, "Selection end", 2.5);
	await expectSelection(app, 2, 2.5);
	await expectVisibleRange(app, 0, 0.75);
	await choose(app, "View", "Skip to", "Selection Start");
	await expect
		.poll(async () => {
			const [start, end] = await visibleRange(app);
			return start <= 2 && 2 <= end;
		})
		.toBe(true);
});
