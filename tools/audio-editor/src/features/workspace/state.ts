import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { accepts } from "@openware/tool-sdk/protocol";
import { type Args, type Command, runCommand } from "../../model/command.ts";
import { chooseFiles } from "../../model/files.ts";
import { pushState } from "../../model/history.ts";
import { inSteps } from "../../model/progress.ts";
import { addTrack, project } from "../../model/project.ts";
import { type DecodedAudio, decodeInFormat } from "../../model/session-parts.ts";
import { trackName } from "../../shared/track-name.ts";
import { t } from "../../text.ts";
import { decodeWav } from "./logic/decode-wav.ts";

/** The highest sample rate and the most channels an imported file may have. */
const MAX_RATE = 768000;
const MAX_CHANNELS = 32;

/** The audio of a format the tool has no decoder for, as the browser decodes it; outside a browser this fails. */
async function decodeInBrowser(bytes: Uint8Array): Promise<DecodedAudio> {
	const context = new OfflineAudioContext(1, 1, project.rate);
	const buffer = await context.decodeAudioData(bytes.slice().buffer);
	const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) =>
		buffer.getChannelData(c),
	);
	return { sampleRate: buffer.sampleRate, channels };
}

/** Whether decoded audio has a sample rate and channels a track can hold. */
const holdable = ({ sampleRate, channels }: DecodedAudio) =>
	sampleRate >= 1 &&
	sampleRate <= MAX_RATE &&
	channels.length >= 1 &&
	channels.length <= MAX_CHANNELS;

/** The audio of a file in a format other than WAV: decoded a step at a time with its progress shown, or by the browser; undefined once Cancel stops it. */
function decodeOther(file: HeadlessFile): Promise<DecodedAudio | undefined> {
	const decoding = decodeInFormat(file);
	if (decoding === undefined) return decodeInBrowser(file.bytes);
	return inSteps(decoding, {
		title: "Import",
		message: t("Importing {name}", { name: file.name }),
	});
}

/** The file's audio: WAV exactly as stored, the other formats as their decoders read them, and any else as the browser decodes it; undefined once Cancel stops it. */
async function decode(file: HeadlessFile): Promise<DecodedAudio | undefined> {
	const audio = decodeWav(file.bytes) ?? (await decodeOther(file));
	if (audio !== undefined && !holdable(audio))
		throw new Error(`${file.name} has no audio a track can hold.`);
	return audio;
}

/** Each file with its audio, decoded one after another; undefined once Cancel stops one, and a problem for a file that cannot be read. */
async function decodeEach(files: readonly HeadlessFile[]) {
	const decoded: { file: HeadlessFile; audio: DecodedAudio }[] = [];
	for (const file of files) {
		const audio = await decode(file).catch(() => {
			throw new Error(`${file.name} is not a readable audio file.`);
		});
		if (audio === undefined) return undefined;
		decoded.push({ file, audio });
	}
	return decoded;
}

/** Imports each file as a new track below the others, in the order given; one that cannot be read, or Cancel while one is decoded, imports none. */
export async function importFiles(files: readonly HeadlessFile[]): Promise<void> {
	const decoded = await decodeEach(files);
	for (const { file, audio } of decoded ?? []) {
		addTrack(trackName(file.name), audio.sampleRate, audio.channels);
		pushState(`Imported ${file.name}`, "Import");
	}
}

/** File > Import > Audio, run with the chosen files. */
const importAudio: Command = {
	id: "file.import-audio",
	name: "Audio",
	keys: "Ctrl+Shift+I",
	run: ({ files }: Args) => importFiles(files as HeadlessFile[]),
};

/** The types File > Import > Audio takes: any audio, and the extensions of the formats the tool reads. */
const AUDIO_TYPES = "audio/*,.wav,.aif,.aiff,.aifc,.au,.snd,.mp3,.ogg,.oga,.opus,.flac";

/** Asks Openware for audio files and imports what is chosen. */
export function chooseAudio(): void {
	chooseFiles(AUDIO_TYPES, (files) => runCommand(importAudio, { files }));
}

/** Imports an audio file another app hands the editor at once, as File > Import > Audio imports it: Openware gives the offered file without a chooser. */
export function importOffered(files: Openware["files"]): void {
	files.onOffered((offer) => {
		if (accepts(offer, AUDIO_TYPES.split(","))) chooseAudio();
	});
}

/** File > Import's commands, which choose the files first. */
export const importCommands: Command[] = [
	{ name: "Audio", keys: "Ctrl+Shift+I", run: chooseAudio },
];

export const commands: Command[] = [importAudio];
