import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import {
	type App,
	applyEffect,
	button,
	choose,
	clickAt,
	dialog,
	expect,
	expectNear,
	expectSpans,
	exportAudio,
	focusTool,
	importEach,
	input,
	press,
	type Setting,
	type Span,
	selectAll,
	selectTime,
	setControls,
	spans,
	TOLERANCE,
	test,
	trackButton,
	visibleRange,
} from "./support.ts";

/** Sets controls on the Tracks Behaviors page of Preferences and presses OK. */
async function setBehaviours(app: App, settings: Record<string, Setting>): Promise<void> {
	await choose(app, "Edit", "Preferences");
	const window = dialog(app, "Preferences");
	await window
		.getByRole("tablist", { name: "Pages" })
		.getByRole("tab", { name: "Tracks Behaviors" })
		.click();
	const panel = window.getByRole("tabpanel", { name: "Tracks Behaviors" });
	await panel.waitFor("visible");
	await setControls(panel, settings);
	await button(window, "OK").click();
	await window.waitFor("hidden");
}

const near = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance;

/** Expects a track's clips to match `expected` within `tolerance`, checking names where given. */
async function expectSpansAbout(
	app: App,
	trackName: string,
	expected: (Omit<Span, "name"> & { name?: string })[],
	tolerance: number,
): Promise<void> {
	await expect
		.poll(
			async () => {
				const found = await spans(app, trackName);
				return (
					found.length === expected.length &&
					found.every((span, i) => {
						const want = expected[i];
						return (
							want !== undefined &&
							(want.name === undefined || span.name === want.name) &&
							near(span.start, want.start, tolerance) &&
							near(span.end, want.end, tolerance)
						);
					})
				);
			},
			{ message: `${trackName} holds ${JSON.stringify(expected)} within ${tolerance} s` },
		)
		.toBe(true);
}

test("audio.edit-behaviours.select-all", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setBehaviours(app, { "Select all audio if selection required": true });
	await applyEffect(app, ["Effect", "Volume and Compression", "Amplify"], {
		"Amplification (dB)": -6,
	});
	expect(await app.getByRole(["dialog", "alert"]).count()).toBe(0);
	expectNear(peakDb(await exportAudio(app)), -12.04, TOLERANCE.level, "peak");
});

test("audio.edit-behaviours.move-clips", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectAll(app);
	await choose(app, "Edit", "Audio Clips", "Detach at Silences");
	await expectSpans(app, "gap", ["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
	await setBehaviours(app, { "Editing a clip can move other clips": true });
	await clickAt(app, { track: "gap", at: 0.25, clickCount: 2 });
	await choose(app, "Edit", "Delete");
	await expectSpans(app, "gap", ["gap, 0.000 to 0.500 s"]);
	expectNear(lengthSeconds(await exportAudio(app)), 0.5, TOLERANCE.length, "length");
});

test("audio.edit-behaviours.new-clips", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setBehaviours(app, { "Always paste audio as new clips": true });
	await press(app, "ControlOrMeta+A", "ControlOrMeta+C");
	const [from, to] = await visibleRange(app);
	await clickAt(app, { track: "tone", at: 0.5 });
	await press(app, "ControlOrMeta+V");
	await expectSpansAbout(
		app,
		"tone",
		[
			{ name: "tone", start: 0, end: 0.5 },
			{ start: 0.5, end: 1.5 },
			{ name: "tone", start: 1.5, end: 2 },
		],
		(to - from) / 100,
	);
});

test("audio.edit-behaviours.type-label", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setBehaviours(app, { "Type to create a label": true });
	await selectTime(app, { track: "tone", start: 0.2, end: 0.4 });
	await focusTool(app);
	await input.type("Go");
	await input.press("Enter");
	await expectSpans(app, "Labels 1", ["Go, 0.200 to 0.400 s"]);
});

test("audio.edit-behaviours.solo", async ({ app }) => {
	await importEach(app, "tone.wav", "gap.wav");
	await setBehaviours(app, { "Solo button": "Simple" });
	await trackButton(app, "tone", "Solo").click();
	await trackButton(app, "gap", "Solo").click();
	await expect.poll(() => trackButton(app, "gap", "Solo").isPressed()).toBe(true);
	await expect.poll(() => trackButton(app, "tone", "Solo").isPressed()).toBe(false);
});
