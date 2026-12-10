import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { type Args, type Command, command, runCommand } from "../../model/command.ts";
import { chooseFiles } from "../../model/files.ts";
import { pushState } from "../../model/history.ts";
import { addTrack, project } from "../../model/project.ts";
import { transport } from "../../model/transport.ts";
import type { SampleEncoding } from "../../shared/pcm-data.ts";
import { readPcm } from "../../shared/read-pcm.ts";
import { trackName } from "../../shared/track-name.ts";
import { guessRawFormat, type RawLayout } from "./logic/guess-raw-format.ts";

/** Everything Import Raw Data asks: the layout, where the samples start, how much of them to take and their rate. */
export interface RawSettings extends RawLayout {
	startOffset: number;
	/** In percent of what follows the start offset. */
	amountToImport: number;
	sampleRate: number;
}

/** Each encoding the dialog offers, by its name in decodeAudio, with its label. */
export const ENCODINGS: [SampleEncoding, string][] = [
	["pcm16", "Signed 16-bit PCM"],
	["pcm24", "Signed 24-bit PCM"],
	["pcm32", "Signed 32-bit PCM"],
	["pcm8u", "Unsigned 8-bit PCM"],
	["pcm8", "Signed 8-bit PCM"],
	["float32", "32-bit float"],
	["float64", "64-bit float"],
	["ulaw", "U-Law"],
	["alaw", "A-Law"],
];
/** Each byte order, with its label. */
export const BYTE_ORDERS: [string, string][] = [
	["none", "No endianness"],
	["little", "Little-endian"],
	["big", "Big-endian"],
	["default", "Default endianness"],
];
/** The most channels, and the highest sample rate, raw data may have. */
export const MAX_CHANNELS = 16;
const MAX_RATE = 768000;

/** The files being imported and the settings the dialog opens with, while it is open. */
export const [rawImport, setRawImport] = createSignal<{
	files: HeadlessFile[];
	settings: RawSettings;
}>();

/** The dialog's guess for `files`: the first file's layout, from the start, all of it, at the project's rate. */
function guessed(files: HeadlessFile[]): RawSettings {
	const layout = guessRawFormat(files[0]?.bytes ?? new Uint8Array());
	return { ...layout, startOffset: 0, amountToImport: 100, sampleRate: project.rate };
}

/** The chosen files, each with a name and bytes; a problem when there are none. */
function chosenFiles(files: unknown): HeadlessFile[] {
	const valid = (file: unknown): file is HeadlessFile =>
		typeof (file as HeadlessFile | null)?.name === "string" &&
		(file as HeadlessFile).bytes instanceof Uint8Array;
	if (!Array.isArray(files) || files.length === 0 || !files.every(valid))
		throw new Error("Choose the files of raw data to import.");
	return files;
}

/** `value` when it is a whole number from `min` to `max`, the default when left out, else a problem naming `label`. */
function wholeNumber(
	value: unknown,
	fallback: number,
	[min, max, label]: [number, number, string],
): number {
	if (value === undefined) return fallback;
	if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max)
		throw new Error(`${label} must be a whole number from ${min} to ${max}.`);
	return value;
}

/** `value` when it is one of `options`, the default when left out, else a problem naming `label`. */
function oneOf<T extends string>(
	value: unknown,
	fallback: T,
	[options, label]: [readonly [T, string][], string],
): T {
	if (value === undefined) return fallback;
	const found = options.find(([option]) => option === value);
	if (found === undefined)
		throw new Error(`${label} must be one of ${options.map(([option]) => option).join(", ")}.`);
	return found[0];
}

/** The settings the arguments give, each left out keeping the guess; a problem for one out of range. */
function settingsOf(args: Args, guess: RawSettings): RawSettings {
	const amount = args.amountToImport ?? guess.amountToImport;
	if (typeof amount !== "number" || !(amount > 0 && amount <= 100))
		throw new Error("Amount to import (%) must be above 0 and at most 100.");
	return {
		encoding: oneOf(args.encoding, guess.encoding, [ENCODINGS, "Encoding"]),
		byteOrder: oneOf(args.byteOrder, guess.byteOrder, [BYTE_ORDERS, "Byte order"]),
		channels: wholeNumber(args.channels, guess.channels, [1, MAX_CHANNELS, "Channels"]),
		startOffset: wholeNumber(args.startOffset, guess.startOffset, [
			0,
			Number.MAX_SAFE_INTEGER,
			"Start offset (bytes)",
		]),
		amountToImport: amount,
		sampleRate: wholeNumber(args.sampleRate, guess.sampleRate, [1, MAX_RATE, "Sample rate (Hz)"]),
	};
}

/** The channels of a file read with the settings: from the start offset, the share of the rest to import. */
function channelsOf(file: HeadlessFile, settings: RawSettings): Float32Array[] {
	const rest = file.bytes.subarray(Math.min(settings.startOffset, file.bytes.length));
	const data = rest.subarray(0, Math.floor((rest.length * settings.amountToImport) / 100));
	const channels = readPcm(data, { ...settings, littleEndian: settings.byteOrder !== "big" });
	if ((channels[0]?.length ?? 0) === 0)
		throw new Error(`${file.name} holds no samples to import after the start offset.`);
	return channels;
}

/** Imports each file as a new track named after it, all with the same settings, as one step; a problem imports none. */
function importRaw(args: Args): void {
	const files = chosenFiles(args.files);
	const settings = settingsOf(args, guessed(files));
	const read = files.map((file) => ({ file, channels: channelsOf(file, settings) }));
	for (const { file, channels } of read)
		addTrack(trackName(file.name), settings.sampleRate, channels);
	pushState(
		`Imported raw data from '${files.map(({ name }) => name).join("', '")}'`,
		"Import Raw Data",
	);
}

/** The Import Raw Data dialog's Import. */
const importRawCommand = command("file.import-raw", "Import", undefined, importRaw);

const notPlaying = () => transport.state !== "Playing";

/** File > Import > Raw Data: a file chooser for any file, then the Import Raw Data dialog with a guess at its format. */
export const importRawItem: Command = {
	name: "Raw Data",
	enabled: notPlaying,
	run: () => chooseFiles("", (files) => setRawImport({ files, settings: guessed(files) })),
};

/** Runs Import with the settings the dialog shows. */
export const importWith = (files: HeadlessFile[], settings: RawSettings) =>
	runCommand(importRawCommand, { files, ...settings });

export const commands = [importRawCommand];
