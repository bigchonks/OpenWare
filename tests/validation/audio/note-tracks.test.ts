import { midiNotes } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { type Editor, emptyEditor, expectNear, fixture, TOLERANCE, trackNames } from "./support.ts";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** An empty project with melody.mid imported. */
async function melody(): Promise<Editor> {
	const tool = await emptyEditor();
	await tool.run("file.import-midi", { files: [fixture("melody.mid")] });
	expect(trackNames(tool)).toEqual(["melody"]);
	return tool;
}

/** The notes of the note track at `index` as its Notes list names them, such as C4, 0.000 to 0.500 s. */
function noteSpans(tool: Editor, index: number): string[] {
	const track = tool.state().tracks[index];
	if (track?.kind !== "note") throw new Error(`Track ${index} is not a note track`);
	return track.notes.map((note) => {
		const name = `${NOTE_NAMES[note.pitch % 12]}${Math.floor(note.pitch / 12) - 1}`;
		return `${name}, ${note.start.toFixed(3)} to ${note.end.toFixed(3)} s`;
	});
}

test("audio.note-tracks.import", async () => {
	const tool = await melody();
	expect(noteSpans(tool, 0)).toEqual(["C4, 0.000 to 0.500 s"]);
});

test("audio.note-tracks.export", async () => {
	const tool = await melody();
	await tool.run("track.up-octave", { track: 0 });
	expect(noteSpans(tool, 0)).toEqual(["C5, 0.000 to 0.500 s"]);
	const saved = midiNotes((await tool.save({ format: "midi" })).bytes);
	expect(saved).toHaveLength(1);
	expect(saved[0]?.note).toBe(72);
	expectNear(saved[0]?.start ?? Number.NaN, 0, TOLERANCE.length, "note start");
	expectNear(saved[0]?.end ?? Number.NaN, 0.5, TOLERANCE.length, "note end");
});
