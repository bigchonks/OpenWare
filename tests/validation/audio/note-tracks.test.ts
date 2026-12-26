import { midiNotes } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import { type Editor, emptyEditor, expectNear, random, TOLERANCE, trackNames } from "./support.ts";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** A note drawn for the run: its MIDI pitch, and where it starts and ends in seconds. */
interface Note {
	pitch: number;
	start: number;
	end: number;
}

/** A MIDI variable-length quantity. */
function quantity(value: number): number[] {
	const bytes = [value & 0x7f];
	for (let rest = value >> 7; rest > 0; rest >>= 7) bytes.unshift((rest & 0x7f) | 0x80);
	return bytes;
}

/**
 * melody.mid as it is made, with its note drawn from `values`: format 0, 480 ticks per quarter
 * note at 120 bpm, so 960 ticks a second, one note from C3 to C5 starting and ending on a 40th of
 * a second.
 */
function melody(values: Random): { file: HeadlessFile; note: Note } {
	const note = { pitch: values.int(48, 72), start: values.int(0, 20) / 40, end: 0 };
	note.end = note.start + values.int(10, 40) / 40;
	const [on, off] = [Math.round(note.start * 960), Math.round(note.end * 960)];
	const events = [
		...[0x00, 0xff, 0x03, 0x06, ...new TextEncoder().encode("melody")],
		...[0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20],
		...quantity(on),
		0x90,
		note.pitch,
		0x64,
		...quantity(off - on),
		0x80,
		note.pitch,
		0x40,
		...[0x00, 0xff, 0x2f, 0x00],
	];
	const length = [24, 16, 8, 0].map((shift) => (events.length >> shift) & 0xff);
	const bytes = [
		...new TextEncoder().encode("MThd"),
		0,
		0,
		0,
		6,
		0,
		0,
		0,
		1,
		0x01,
		0xe0,
		...new TextEncoder().encode("MTrk"),
		...length,
		...events,
	];
	return { file: { name: "melody.mid", bytes: new Uint8Array(bytes) }, note };
}

/** An empty project with a melody.mid drawn for `id` imported. */
async function withMelody(id: string): Promise<{ tool: Editor; note: Note }> {
	const { file, note } = melody(random(id));
	const tool = await emptyEditor();
	await tool.run("file.import-midi", { files: [file] });
	expect(trackNames(tool)).toEqual(["melody"]);
	return { tool, note };
}

/** A note as the Notes list names it, such as C4, 0.000 to 0.500 s. */
function noteName({ pitch, start, end }: Note): string {
	const name = `${NOTE_NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
	return `${name}, ${start.toFixed(3)} to ${end.toFixed(3)} s`;
}

/** The notes of the note track at `index` as its Notes list names them. */
function noteSpans(tool: Editor, index: number): string[] {
	const track = tool.state().tracks[index];
	if (track?.kind !== "note") throw new Error(`Track ${index} is not a note track`);
	return track.notes.map(noteName);
}

test("audio.note-tracks.import", async () => {
	const { tool, note } = await withMelody("audio.note-tracks.import");
	expect(noteSpans(tool, 0)).toEqual([noteName(note)]);
	// Every change to the project is a step of the history.
	await tool.run("history.undo");
	expect(trackNames(tool), "the tracks once the import is undone").toEqual([]);
});

test("audio.note-tracks.export", async () => {
	const { tool, note } = await withMelody("audio.note-tracks.export");
	await tool.run("track.up-octave", { track: 0 });
	const raised = { ...note, pitch: note.pitch + 12 };
	expect(noteSpans(tool, 0)).toEqual([noteName(raised)]);
	const saved = midiNotes((await tool.save({ format: "midi" })).bytes);
	expect(saved).toHaveLength(1);
	expect(saved[0]?.note).toBe(raised.pitch);
	expectNear(saved[0]?.start ?? Number.NaN, note.start, TOLERANCE.length, "note start");
	expectNear(saved[0]?.end ?? Number.NaN, note.end, TOLERANCE.length, "note end");
	await tool.run("history.undo");
	expect(noteSpans(tool, 0), "the notes once Up Octave is undone").toEqual([noteName(note)]);
});
