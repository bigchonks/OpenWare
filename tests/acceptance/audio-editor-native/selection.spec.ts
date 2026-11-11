import {
	type App,
	clickAt,
	dragAcross,
	expect,
	expectSelection,
	expectSelectionAbout,
	importEach,
	input,
	pointAt,
	press,
	readSelection,
	selectionField,
	selectTime,
	setControl,
	settle,
	test,
	trackButton,
	typeTime,
	waveform,
} from "./support.ts";

/** Expects a track's name button to read as pressed, or not. */
async function expectTrackSelected(app: App, name: string, selected: boolean): Promise<void> {
	await expect.poll(() => trackButton(app, name, name).isPressed()).toBe(selected);
}

async function expectField(app: App, name: string, value: string): Promise<void> {
	await expect.poll(() => selectionField(app, name).text()).toBe(value);
}

test("audio.selection.drag", async ({ app }) => {
	await importEach(app, "tone.wav");
	await dragAcross(app, { track: "tone", from: 0.25, to: 0.75 });
	await expectTrackSelected(app, "tone", true);
	await expectSelectionAbout(app, 0.25, 0.75);
});

test("audio.selection.shift-click", async ({ app }) => {
	await importEach(app, "tone.wav");
	await clickAt(app, { track: "tone", at: 0.25 });
	await clickAt(app, { track: "tone", at: 0.75, modifiers: ["Shift"] });
	await expectSelectionAbout(app, 0.25, 0.75);
});

test("audio.selection.typed", async ({ app }) => {
	await importEach(app, "tone.wav");
	await clickAt(app, { track: "tone", at: 0.1 });
	await typeTime(app, "Selection start", 0.2);
	await typeTime(app, "Selection end", 0.6);
	await expectField(app, "Selection start", "00:00:00.200");
	await expectField(app, "Selection end", "00:00:00.600");
	await expectTrackSelected(app, "tone", true);
});

test("audio.selection.tracks", async ({ app }) => {
	await importEach(app, "tone.wav", "gap.wav");
	await input.drag(
		await pointAt(app, waveform(app, "tone"), 0.2),
		await pointAt(app, waveform(app, "gap"), 0.8),
	);
	await settle();
	await expectTrackSelected(app, "tone", true);
	await expectTrackSelected(app, "gap", true);
	await expectSelectionAbout(app, 0.2, 0.8);
	const [start, end] = await readSelection(app);
	await trackButton(app, "gap", "gap").click({ modifiers: ["ControlOrMeta"] });
	await expectTrackSelected(app, "tone", true);
	await expectTrackSelected(app, "gap", false);
	await expectSelection(app, start, end);
});

test("audio.selection.all", async ({ app }) => {
	await importEach(app, "tone.wav", "gap.wav");
	await press(app, "ControlOrMeta+A");
	await expectTrackSelected(app, "tone", true);
	await expectTrackSelected(app, "gap", true);
	await expectField(app, "Selection start", "00:00:00.000");
	await expectField(app, "Selection end", "00:00:03.000");
});

test("audio.selection.mode", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0.25, end: 0.75 });
	// The combobox's list opens as a popup outside the toolbar, so its options are looked for in the whole app.
	await setControl(app.window(), "Selection mode", "Start and Length");
	await expectField(app, "Selection start", "00:00:00.250");
	await expectField(app, "Selection length", "00:00:00.500");
	await expect.poll(() => selectionField(app, "Selection end").count()).toBe(0);
});
