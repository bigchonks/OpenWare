import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import type { Command } from "../../model/command.ts";
import { audibleTracks, project, projectEnd, type Track, warped } from "../../model/project.ts";
import { type Encoding, encodeWav } from "./logic/encode-wav.ts";
import { mixDown } from "./logic/mix-down.ts";
import { withExtension } from "./logic/with-extension.ts";

/** What the Export Audio dialog sets, named as the headless session's save options. */
export interface ExportSettings {
	name: string;
	/** wav, or a format Export Formats adds, such as flac; the file's extension is the format's name. */
	format: string;
	channels: number;
	rate: number;
	encoding: string;
	/** The options of the other formats: MP3's bit rate mode, the bit rate in kbps, the quality, FLAC's level and bit depth. */
	bitrateMode: string;
	bitrate: number;
	quality?: number | string;
	level: number;
	bitDepth: number;
	range: "project" | "selection" | "multiple";
	trimBlank: boolean;
	/** For Multiple files: split, naming, numbering prefix, and whether audio before the first label gets a file. */
	split: "labels" | "tracks";
	naming: "name" | "number-before" | "number-after";
	fileNamePrefix: string;
	includeAudioBeforeFirstLabel: boolean;
}

/** The settings the Export Audio dialog opens with that differ from its defaults, such as a format; undefined while it is closed. */
const [exportOpen, setExportOpen] = createSignal<Partial<ExportSettings> | undefined>();
const hasTracks = () => project.tracks.length > 0;

/** The File menu's export commands. */
export const exportCommands: Command[] = [
	{
		name: "Export Audio",
		keys: "Ctrl+Shift+E",
		enabled: hasTracks,
		run: () => setExportOpen({}),
	},
];

/** The formats Extra > Export offers, each its name in the menu and its format. */
const EXPORT_AS: [name: string, format: string][] = [
	["MP3", "mp3"],
	["WAV", "wav"],
	["OGG", "ogg"],
	["FLAC", "flac"],
];

/** Extra > Export: items opening Export Audio with a format chosen, or with the selection as its range. */
export const exportAsCommands: Command[] = [
	...EXPORT_AS.map(([name, format]) => ({
		name: `Export as ${name}`,
		enabled: hasTracks,
		run: () => setExportOpen({ format }),
	})),
	{
		name: "Export Selected Audio",
		enabled: () => canExportSelection(),
		run: () => setExportOpen({ range: "selection" }),
	},
];

/** The settings the dialog opens with for `format`: named after the project or its first track, mono when every track heard is mono and centred. */
export function exportDefaults(format = "wav"): ExportSettings {
	const named = project.name || project.tracks[0]?.name || "untitled";
	return {
		name: `${named}.${format}`,
		format,
		channels: audibleTracks().every(({ channels, pan }) => channels.length === 1 && !pan) ? 1 : 2,
		rate: project.rate,
		encoding: "pcm16",
		...{ bitrateMode: "preset", bitrate: 128, level: 5, bitDepth: 16 },
		range: "project",
		trimBlank: false,
		...{
			split: "labels",
			naming: "name",
			fileNamePrefix: named,
			includeAudioBeforeFirstLabel: false,
		},
	};
}

/** The settings the session's save options ask for, with the dialog's defaults for those they leave out. */
export const settingsFrom = (options: Readonly<Record<string, unknown>>) =>
	({ ...exportDefaults(String(options.format ?? "wav")), ...options }) as ExportSettings;

/** True when a time range is selected on at least one track, so the selection can be exported. */
export function canExportSelection(): boolean {
	return project.selection.end > project.selection.start && project.tracks.some((t) => t.selected);
}

/** The tracks heard in the chosen range and the time span it covers. */
function exportedSpan(settings: ExportSettings) {
	if (settings.range === "selection") {
		return { tracks: audibleTracks().filter((track) => track.selected), ...project.selection };
	}
	const starts = project.tracks.flatMap((track) => track.clips.map((clip) => clip.start));
	const start = settings.trimBlank ? Math.min(projectEnd(), ...starts) : 0;
	return { tracks: audibleTracks(), start, end: projectEnd() };
}

/** What one exported file holds: the tracks heard in it, its span and its name. */
export interface ExportPart {
	tracks: readonly Track[];
	start: number;
	end: number;
	name: string;
}

/** How a format writes the mix: its extension, the rate the mix is made at, and the encoding. */
export interface FileEncoder {
	extension: string;
	rate: number;
	encode: (channels: readonly Float32Array[], rate: number) => Uint8Array | Promise<Uint8Array>;
}

/** The encodings a WAV file holds. */
const WAV_ENCODINGS: readonly string[] = [
	"pcm16",
	"pcm24",
	"pcm32",
	"pcm8u",
	"float32",
	"float64",
	"ulaw",
	"alaw",
];

/** The WAV writer of the settings, refusing an encoding WAV does not hold. */
function wavEncoder(settings: ExportSettings): FileEncoder {
	const { encoding } = settings;
	if (!WAV_ENCODINGS.includes(encoding))
		throw new Error(`WAV (Microsoft) cannot hold ${encoding} samples.`);
	return {
		extension: "wav",
		rate: settings.rate,
		encode: (channels, rate) => encodeWav(channels, rate, encoding as Encoding),
	};
}

/** A part mixed as the settings ask, written by `encoder`, a WAV file by default, named after the part. */
export async function exportPart(
	settings: ExportSettings,
	part: ExportPart,
	encoder: FileEncoder = wavEncoder(settings),
): Promise<HeadlessFile> {
	const { rate } = encoder;
	const mix = mixDown(part.tracks, {
		start: part.start,
		end: part.end,
		rate,
		channels: settings.channels,
	});
	const played = warped(mix, rate, part.start);
	return {
		name: withExtension(part.name, encoder.extension),
		bytes: await encoder.encode(played, rate),
	};
}

/** The chosen range mixed as the settings ask, written by `encoder`, a WAV file by default. */
export function exportFile(settings: ExportSettings, encoder?: FileEncoder): Promise<HeadlessFile> {
	const { tracks, start, end } = exportedSpan(settings);
	if (tracks.length === 0 && project.tracks.length > 0) throw new Error("All audio is muted.");
	return exportPart(settings, { tracks, start, end, name: settings.name }, encoder);
}

export { exportOpen, setExportOpen };
