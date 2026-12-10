import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile } from "@openware/tool-sdk/headless";
import {
	type Args,
	type Command,
	command,
	interfaceSession,
	runCommand,
	trackCommand,
	trackItem,
} from "../../model/command.ts";
import { chooseFiles } from "../../model/files.ts";
import { pushState } from "../../model/history.ts";
import { newTrack, project, setProject, type Track } from "../../model/project.ts";
import { addSaveFormat } from "../../model/session-parts.ts";
import { transport } from "../../model/transport.ts";
import { trackName } from "../../shared/track-name.ts";
import { readMidi } from "./logic/read-midi.ts";
import { writeMidi } from "./logic/write-midi.ts";

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
/** A note's name with its octave, such as C4 for middle C, MIDI note 60. */
export const noteName = (pitch: number) => `${NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;

const notPlaying = () => transport.state !== "Playing";
const noteTracks = () => project.tracks.filter((track) => track.notes);

/** The notes of the MIDI file `file`; one that cannot be read is a problem naming it. */
function notesIn({ name, bytes }: HeadlessFile) {
	try {
		return readMidi(bytes);
	} catch {
		throw new Error(`${name} is not a MIDI file that can be read.`);
	}
}
/** Adds each MIDI file in `files` as a note track named after it, as one step. */
function importMidi({ files }: Args): void {
	const read = (files as HeadlessFile[]).map((file) => ({
		...newTrack(trackName(file.name), project.rate, [], []),
		notes: notesIn(file),
	}));
	setProject("tracks", (tracks) => [...tracks, ...read]);
	pushState(`Imported MIDI from '${read.map(({ name }) => name).join("', '")}'`, "Import MIDI");
}
const importCommand = command("file.import-midi", "MIDI", undefined, importMidi);

/** Moves every note of the note track `track` by `semitones`, as one step named `name`; notes moved beyond MIDI's 0 to 127 are a problem. */
function shiftNotes(track: Track, semitones: number, name: string): void {
	const notes = track.notes?.map((note) => ({ ...note, pitch: note.pitch + semitones }));
	if (!notes) return;
	if (notes.some(({ pitch }) => pitch < 0 || pitch > 127))
		throw new Error(`The notes of '${track.name}' would go beyond the range of MIDI notes.`);
	setProject("tracks", (each) => each.id === track.id, "notes", notes);
	pushState(`Moved the notes of '${track.name}' ${semitones > 0 ? "up" : "down"} an octave`, name);
}
const octaveCommand = (id: string, name: string, semitones: number): Command => ({
	...trackCommand(id, name, (track) => shiftNotes(track, semitones, name)),
	enabled: notPlaying,
});
const upCommand = octaveCommand("track.up-octave", "Up Octave", 12);
const downCommand = octaveCommand("track.down-octave", "Down Octave", -12);

// Saves the note tracks' notes together as one MIDI file, named after the first note track.
addSaveFormat("midi", ({ name }) => {
	const [first] = noteTracks();
	if (first === undefined) throw new Error("There are no note tracks to export.");
	const notes = noteTracks().flatMap((track) => track.notes ?? []);
	return { name: String(name ?? `${first.name}.mid`), bytes: writeMidi(notes) };
});

/** File > Import > MIDI: a file chooser for .mid and .midi files. */
export const importMidiItem: Command = {
	name: "MIDI",
	enabled: notPlaying,
	run: () => chooseFiles(".mid,.midi", (files) => runCommand(importCommand, { files })),
};
/** File > Export Other > Export MIDI, which saves the note tracks as a MIDI file to `openware`; disabled while there are none. */
export const exportMidiItem = (openware: Openware): Command => ({
	name: "Export MIDI",
	enabled: () => noteTracks().length > 0,
	run: async () => {
		const file = await interfaceSession().save({ format: "midi" });
		await openware.files.save({ name: file.name, data: file.bytes, type: "audio/midi" });
	},
});
/** What a note track's Track menu adds: Up Octave and Down Octave. */
export const noteTrackMenu = (track: Track): Command[] =>
	track.notes ? [trackItem(track, upCommand), trackItem(track, downCommand)] : [];

export const commands = [importCommand, upCommand, downCommand];
