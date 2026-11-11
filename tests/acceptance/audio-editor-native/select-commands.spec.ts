import {
	type App,
	choose,
	clickAt,
	dragAcross,
	expect,
	expectSelection,
	expectSelectionAbout,
	expectSpans,
	exportAudio,
	importEach,
	press,
	selectAll,
	selectionField,
	selectTime,
	setCursor,
	test,
	trackButton,
} from "./support.ts";

/** Expects the Selection toolbar to read `start` and `end` as shown, such as 00:00:00.200. */
async function expectFields(app: App, start: string, end: string): Promise<void> {
	await expect.poll(() => selectionField(app, "Selection start").text()).toBe(start);
	await expect.poll(() => selectionField(app, "Selection end").text()).toBe(end);
}

async function detachAtSilences(app: App): Promise<void> {
	await selectAll(app);
	await choose(app, "Edit", "Audio Clips", "Detach at Silences");
	await expectSpans(app, "gap", ["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
}

test("audio.select-commands.all-tracks", async ({ app }) => {
	await importEach(app, "tone.wav", "gap.wav");
	await dragAcross(app, { track: "tone", from: 0.2, to: 0.8 });
	await press(app, "ControlOrMeta+Shift+K");
	await expect.poll(() => trackButton(app, "tone", "tone").isPressed()).toBe(true);
	await expect.poll(() => trackButton(app, "gap", "gap").isPressed()).toBe(true);
	await expectSelectionAbout(app, 0.2, 0.8);
});

test("audio.select-commands.to-ends", async ({ app }) => {
	await importEach(app, "gap.wav");
	await setCursor(app, { track: "gap", at: 1 });
	await press(app, "Shift+K");
	await expectFields(app, "00:00:01.000", "00:00:03.000");
	await setCursor(app, { track: "gap", at: 2 });
	await press(app, "Shift+J");
	await expectFields(app, "00:00:00.000", "00:00:02.000");
});

test("audio.select-commands.store", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectTime(app, { track: "gap", start: 0.2, end: 0.4 });
	await choose(app, "Select", "Region", "Store Selection");
	await press(app, "ControlOrMeta+A");
	await expectSelection(app, 0, 3);
	await choose(app, "Select", "Region", "Retrieve Selection");
	await expectFields(app, "00:00:00.200", "00:00:00.400");
});

test("audio.select-commands.zero", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0.001, end: 0.5 });
	await press(app, "Z");
	const audio = await exportAudio(app, { range: "Current selection" });
	const samples = audio.channels[0] ?? new Float32Array();
	expect(samples.length, "samples exported").toBeGreaterThan(0);
	expect(Math.abs(samples[0] ?? 1), "the first sample").toBeLessThanOrEqual(0.02);
	expect(Math.abs(samples.at(-1) ?? 1), "the last sample").toBeLessThanOrEqual(0.02);
});

test("audio.select-commands.next-clip", async ({ app }) => {
	await importEach(app, "gap.wav");
	await detachAtSilences(app);
	await clickAt(app, { track: "gap", at: 0.25, clickCount: 2 });
	await expectSelection(app, 0, 0.5);
	await press(app, "Alt+.");
	await expectFields(app, "00:00:02.500", "00:00:03.000");
	await press(app, "Alt+,");
	await expectFields(app, "00:00:00.000", "00:00:00.500");
});
