import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	type App,
	button,
	choose,
	clickAt,
	dialog,
	expect,
	expectNear,
	expectSelection,
	expectSpans,
	exportAudio,
	importEach,
	openMenuPath,
	press,
	type Setting,
	setControls,
	TOLERANCE,
	test,
	track,
} from "./support.ts";

/** Selects the tone clip with a double-click inside it. */
async function selectClip(app: App): Promise<void> {
	await clickAt(app, { track: "tone", at: 0.5, clickCount: 2 });
	await expectSelection(app, 0, 1);
}

/** Opens Pitch and Speed for the selected tone clip, sets `settings` and closes the dialog. */
async function setPitchAndSpeed(app: App, settings: Record<string, Setting>): Promise<void> {
	await choose(app, "Edit", "Audio Clips", "Pitch and Speed");
	const window = dialog(app, "Pitch and Speed - tone");
	await window.waitFor("visible");
	await setControls(window, settings);
	await button(window, "Close").click();
	await window.waitFor("hidden");
}

function clipPitch(app: App) {
	return button(
		track(app, "tone").getByRole("group", { name: "tone, 0.000 to 1.000 s" }),
		"Clip pitch",
	);
}

test("audio.clip-pitch-speed.pitch", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectClip(app);
	await setPitchAndSpeed(app, { Semitones: 12 });
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		880,
		880 * TOLERANCE.frequency,
		"middle-half frequency",
	);
});

test("audio.clip-pitch-speed.speed", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectClip(app);
	await setPitchAndSpeed(app, { "Speed (%)": 200 });
	await expectSpans(app, "tone", ["tone, 0.000 to 0.500 s"]);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 0.5, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.aboutFrequency, "frequency");
});

test("audio.clip-pitch-speed.keys", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectClip(app);
	await press(app, "Alt+ArrowUp", "Alt+ArrowUp", "Alt+ArrowUp");
	await expect.poll(() => clipPitch(app).text()).toBe("+3");
	const audio = await exportAudio(app);
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		523,
		523 * TOLERANCE.aboutFrequency,
		"middle-half frequency",
	);
});

test("audio.clip-pitch-speed.render", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectClip(app);
	await setPitchAndSpeed(app, { Semitones: 12 });
	await expect.poll(() => clipPitch(app).isVisible()).toBe(true);
	await choose(app, "Edit", "Audio Clips", "Render Pitch and Speed");
	const audio = await exportAudio(app);
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		880,
		880 * TOLERANCE.frequency,
		"middle-half frequency",
	);
	await expect.poll(() => button(track(app, "tone"), "Clip pitch").count()).toBe(0);
	const render = await openMenuPath(app, "Edit", "Audio Clips", "Render Pitch and Speed");
	await expect.poll(() => render.isEnabled()).toBe(false);
});
