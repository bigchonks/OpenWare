import type { Openware } from "@openware/tool-sdk";
import type { AudioSent, HeadlessFile } from "@openware/tool-sdk/headless";
import {
	type Args,
	type Command,
	command,
	runCommand,
	runOnTrack,
	type Submenu,
} from "../../model/command.ts";
import { heard, isAudio, project, type Track } from "../../model/project.ts";
import { onSessionStart } from "../../model/session-parts.ts";
import { uniqueNames } from "./logic/unique-names.ts";
import { wavSeconds } from "./logic/wav-seconds.ts";

/** What one sent file of a track holds: the track as it is heard, its span, the file's name and its channel count. */
export interface SendPart {
	tracks: readonly Track[];
	start: number;
	end: number;
	name: string;
	channels: number;
}

/** How the files are made: the export's mixes, which the session hands the feature. */
export interface Exporting {
	/** The mix of the whole project, or of the selected time of the selected tracks, as Export Audio writes it by default. */
	mix: (range: "project" | "selection") => HeadlessFile | Promise<HeadlessFile>;
	/** One part as a WAV file, written as Export Audio writes by default. */
	part: (part: SendPart) => HeadlessFile | Promise<HeadlessFile>;
}

/** Hands files to another app and gives the app that took them, or null when none did. */
type Sender = (files: readonly HeadlessFile[], app: string | null) => Promise<string | null>;

/** A session without the platform sends nowhere: it answers as if the app named took the files. */
const sessionSender: Sender = async (_files, app) => app;
let sender = sessionSender;
// A new session sends nowhere until the frame connects Openware; a restart in place keeps it.
onSessionStart((fresh) => {
	if (fresh) sender = sessionSender;
});

/** Sends through Openware, which asks the person which app takes the files and says how it went. */
export function connectSending(files: Openware["files"]): void {
	sender = async (sent) => {
		const requests = sent.map(({ name, bytes }) => ({ name, data: bytes, type: "audio/wav" }));
		return (await files.send(requests)).app;
	};
}

const audioTracks = () => project.tracks.filter(isAudio);
const selectedTracks = () => audioTracks().filter((track) => track.selected);
const hasAudio = () => audioTracks().length > 0;
const hasSelectedTime = () =>
	project.selection.end > project.selection.start && selectedTracks().length > 0;
const withClips = (track: Track) => track.clips.length > 0;
const hasSelectedTracks = () => selectedTracks().some(withClips);

/** Each of `tracks` whole, from the project's start so that the tracks line up where they arrive, alone as it is heard by itself: with its gain, pan and realtime effects, whether or not it is muted or another is soloed. */
function partsOf(tracks: Track[]): SendPart[] {
	const names = uniqueNames(
		tracks.map((track) => track.name),
		"wav",
	);
	return tracks.map((track, i) => ({
		tracks: [heard(track)],
		start: 0,
		end: Math.max(...track.clips.map((clip) => clip.end)),
		name: names[i] ?? track.name,
		channels: track.channels.length === 1 && !track.pan ? 1 : 2,
	}));
}

/** The track at the index `track` whole, as one of the selected tracks is sent, whether or not it is selected. */
function namedTrack(what: unknown, track: unknown, exporting: Exporting): Promise<HeadlessFile[]> {
	if (what !== undefined && what !== "tracks")
		throw new Error("Send the project, the selection or the tracks.");
	const named = project.tracks[Number(track)];
	if (named === undefined || !isAudio(named) || !withClips(named))
		throw new Error("There is no audio to send.");
	return Promise.all(partsOf([named]).map((part) => exporting.part(part)));
}

/** The files the args ask for: the track `track` names, else what `what` says; nothing to make them from is a problem. */
async function filesFor({ what, track }: Args, exporting: Exporting): Promise<HeadlessFile[]> {
	if (!hasAudio()) throw new Error("There is no audio to send.");
	if (track !== undefined) return namedTrack(what, track, exporting);
	if (what === undefined || what === "project") return [await exporting.mix("project")];
	if (what === "selection") {
		if (!hasSelectedTime()) throw new Error("Select the audio to send first.");
		return [await exporting.mix("selection")];
	}
	if (what !== "tracks") throw new Error("Send the project, the selection or the tracks.");
	if (!hasSelectedTracks()) throw new Error("Select the tracks to send first.");
	return Promise.all(
		partsOf(selectedTracks().filter(withClips)).map((part) => exporting.part(part)),
	);
}

/** Sends the whole project, the selected audio, the selected tracks or one track named by its index to another app, and resolves with the app that took the files and each file's name and length. */
async function sendTo(exporting: Exporting, args: Args): Promise<AudioSent> {
	const files = await filesFor(args, exporting);
	const app = await sender(files, args.app === undefined ? null : String(args.app));
	return {
		app,
		files: files.map(({ name, bytes }) => ({ name, seconds: wavSeconds(bytes) })),
	};
}

/** file.send-to, whose files `exporting` makes. */
export const sendToCommand = (exporting: Exporting): Command =>
	command("file.send-to", "Send To", undefined, (args) => sendTo(exporting, args));

/** file.send-to by its id, which a menu item runs through the session. */
const BY_ID = command("file.send-to", "Send To", undefined, () => undefined);
const send = (what: string) => runCommand(BY_ID, { what });

/** File > Send To: what to send, each item disabled while there is nothing of its kind. */
export const sendToMenu: Submenu = {
	name: "Send To",
	items: [
		{ name: "Selected Audio", enabled: hasSelectedTime, run: () => send("selection") },
		{ name: "Selected Tracks", enabled: hasSelectedTracks, run: () => send("tracks") },
		{ name: "Entire Project", enabled: hasAudio, run: () => send("project") },
	],
};

/** The sends of the right-click menu of a track's audio, each disabled as its item in File > Send To is. */
export const sendSelectedItems: Command[] = [
	{ name: "Send Selected Audio", enabled: hasSelectedTime, run: () => send("selection") },
	{ name: "Send Selected Tracks", enabled: hasSelectedTracks, run: () => send("tracks") },
];

/** Send Track in the Track menu of `track`, which sends that track whole, selected or not; disabled while it has no clips. */
export const sendTrackItem = (track: Track): Command => ({
	name: "Send Track",
	enabled: () => withClips(track),
	run: () => runOnTrack(BY_ID, track),
});
