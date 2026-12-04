import { midiNotes } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	choose,
	chooseFiles,
	chooseFromTrackMenu,
	expect,
	expectNear,
	expectTracks,
	savedThroughDialog,
	TOLERANCE,
	test,
	track,
} from "./support.ts";

async function importMelody(app: App): Promise<void> {
	await choose(app, "File", "Import", "MIDI");
	await chooseFiles(app, ["melody.mid"]);
	await expectTracks(app, ["melody"]);
}

function notes(app: App): NativeLocator {
	return track(app, "melody").getByRole("list", { name: "Notes" }).getByRole("listitem");
}

test("audio.note-tracks.import", async ({ app }) => {
	await importMelody(app);
	await expect.poll(() => notes(app).names()).toEqual(["C4, 0.000 to 0.500 s"]);
});

test("audio.note-tracks.export", async ({ app }) => {
	await importMelody(app);
	await chooseFromTrackMenu(app, "melody", ["Up Octave"]);
	await expect.poll(() => notes(app).names()).toEqual(["C5, 0.000 to 0.500 s"]);
	const file = await savedThroughDialog(app, "melody.mid", () =>
		choose(app, "File", "Export Other", "Export MIDI"),
	);
	const saved = midiNotes(file.bytes);
	expect(saved).toHaveLength(1);
	expect(saved[0]?.note).toBe(72);
	expectNear(saved[0]?.start ?? Number.NaN, 0, TOLERANCE.length, "note start");
	expectNear(saved[0]?.end ?? Number.NaN, 0.5, TOLERANCE.length, "note end");
});
