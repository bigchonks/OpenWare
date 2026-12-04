import { sameSamples } from "@openware/e2e/audio";
import {
	type App,
	button,
	choose,
	chooseFiles,
	choosePaths,
	dialog,
	expect,
	expectSpans,
	expectTracks,
	exportAudio,
	importEach,
	press,
	type SavedFile,
	savedThroughDialog,
	selectTime,
	test,
	trackNames,
} from "./support.ts";

/** Chooses a file the app saved in the system's open dialog. */
async function chooseSaved(app: App, file: SavedFile): Promise<void> {
	await choosePaths(app, [file.path]);
}

test("audio.project.round-trip", async ({ app }) => {
	await importEach(app, "tone.wav", "gap.wav");
	await selectTime(app, { track: "tone", start: 0.25, end: 0.75 });
	await press(app, "ControlOrMeta+K");
	await expectSpans(app, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	const before = await exportAudio(app);
	const saved = await savedThroughDialog(app, "round-trip.audioproj", () =>
		choose(app, "File", "Save Project"),
	);
	await choose(app, "File", "New");
	const ask = dialog(app, "Save changes?");
	await expect
		.poll(async () => (await ask.isVisible()) || (await trackNames(app)).length === 0)
		.toBe(true);
	if (await ask.isVisible()) await button(ask, "No").click();
	await expectTracks(app, []);
	await choose(app, "File", "Open");
	await chooseSaved(app, saved);
	await expectTracks(app, ["tone", "gap"]);
	await expectSpans(app, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	await expectSpans(app, "gap", ["gap, 0.000 to 3.000 s"]);
	const after = await exportAudio(app);
	expect(after.sampleRate).toBe(before.sampleRate);
	expect(after.channels).toHaveLength(before.channels.length);
	before.channels.forEach((channel, i) => {
		expect(
			sameSamples(after.channels[i] ?? new Float32Array(), channel),
			`channel ${i} matches the export made before saving`,
		).toBe(true);
	});
});

test("audio.project.ask", async ({ app }) => {
	await importEach(app, "tone.wav");
	const ask = dialog(app, "Save changes?");
	await choose(app, "File", "New");
	await ask.waitFor("visible");
	await button(ask, "Cancel").click();
	await ask.waitFor("hidden");
	await expectTracks(app, ["tone"]);
	await choose(app, "File", "New");
	await ask.waitFor("visible");
	await button(ask, "No").click();
	await expectTracks(app, []);
});

test("audio.project.open-audio", async ({ app }) => {
	await choose(app, "File", "Open");
	await chooseFiles(app, ["tone.wav"]);
	await expectTracks(app, ["tone"]);
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
});
