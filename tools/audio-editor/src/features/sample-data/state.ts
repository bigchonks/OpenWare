import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { type Args, type Command, command, interfaceSession } from "../../model/command.ts";
import {
	choiceField,
	type Effect,
	noAudioMessage,
	optionValue,
	setDialogFor,
} from "../../model/effect.ts";
import { chooseFiles } from "../../model/files.ts";
import { pushState } from "../../model/history.ts";
import { addTrack, audibleSamples, isAudio, project, type Track } from "../../model/project.ts";
import { addSaveFormat } from "../../model/session-parts.ts";
import { transport } from "../../model/transport.ts";
import { trackName } from "../../shared/track-name.ts";

const EXPORT_DEFAULTS = {
	...{ limitOutputToFirst: 100, measurementScale: "db", index: "none", optionalHeaderText: "" },
	...{ includeHeaderInformation: "none", channelLayoutForStereo: "same-line" },
};
const HEADER_CHOICES = ["None", "Minimal", "Standard", "All"];
const optionsField = (arg: string, label: string, options: [string, string][]) => ({
	arg,
	label,
	options,
});
const exportDialog: Effect = {
	id: "tools.sample-data-export",
	name: "Sample Data Export",
	fields: [
		{ arg: "limitOutputToFirst", label: "Limit output to first", min: 1, step: 1 },
		choiceField("measurementScale", "Measurement scale", ["dB", "Linear"]),
		optionsField("index", "Index (text files only)", [
			["none", "None"],
			["sample-count", "Sample Count"],
			["time", "Time Indexed"],
		]),
		choiceField("includeHeaderInformation", "Include header information", HEADER_CHOICES),
		{ arg: "optionalHeaderText", label: "Optional header text" },
		optionsField("channelLayoutForStereo", "Channel layout for stereo", [
			["same-line", "L-R on Same Line"],
			["alternate-lines", "Alternate Lines"],
			["left-first", "L Channel First"],
		]),
	],
	defaults: EXPORT_DEFAULTS,
	process: (channels) => channels,
};
const importDialog: Effect = {
	id: "tools.sample-data-import",
	name: "Sample Data Import",
	fields: [
		optionsField("invalidDataHandling", "Invalid data handling", [
			["throw", "Throw Error"],
			["zero", "Read as Zero"],
		]),
	],
	defaults: { invalidDataHandling: "throw" },
	process: (channels) => channels,
};
let chosen: readonly HeadlessFile[] = [];

const written = (value: number) => (Number.isFinite(value) ? value.toFixed(6) : "-inf");
function laidOut(
	channels: Float32Array[],
	layout: unknown,
	line: (i: number, values: number[]) => string,
) {
	const indices = [...(channels[0] ?? []).keys()];
	const alone = (samples: Float32Array) => indices.map((i) => line(i, [samples[i] ?? 0]));
	if (layout === "left-first") return channels.flatMap(alone);
	if (layout === "alternate-lines")
		return indices.flatMap((i) => channels.map((samples) => line(i, [samples[i] ?? 0])));
	return indices.map((i) =>
		line(
			i,
			channels.map((samples) => samples[i] ?? 0),
		),
	);
}
function indexOf(index: unknown, time: (i: number) => number): (i: number) => string {
	if (index === "sample-count") return (i) => `${i}\t`;
	return index === "time" ? (i) => `${written(time(i))}\t` : () => "";
}
function headerLines(track: Track, channels: Float32Array[], options: Args): string[] {
	const samples = channels[0]?.length ?? 0;
	const all = channels.flatMap((each) => [...each]);
	const peak = all.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
	const rms = Math.sqrt(all.reduce((sum, sample) => sum + sample * sample, 0) / (all.length || 1));
	const dB = (level: number) => written(20 * Math.log10(level));
	const scale = options.measurementScale === "linear" ? "linear" : "dB";
	const lines = [
		`Sample Rate: ${track.sampleRate} Hz. Sample values on ${scale} scale.`,
		`Length processed: ${samples} samples, ${written(samples / track.sampleRate)} seconds.`,
		`Peak amplitude: ${written(peak)} (lin) ${dB(peak)} dB. Unweighted RMS: ${dB(rms)} dB.`,
		`Track: ${track.name}. Channels: ${channels.length}. Start: ${project.selection.start} s.`,
	];
	// Minimal gives two lines, Standard three, All every line.
	const level = HEADER_CHOICES.map(optionValue).indexOf(String(options.includeHeaderInformation));
	const shown = level > 0 ? lines.slice(0, level + 1) : [];
	return [String(options.optionalHeaderText ?? ""), ...shown].filter((line) => line !== "");
}
function sampleDataText(options: Args): string {
	const settings = { ...EXPORT_DEFAULTS, ...options };
	const track = project.tracks.find((each) => each.selected && isAudio(each));
	const { start, end } = project.selection;
	if (track === undefined || end <= start) throw new Error(noAudioMessage("Sample Data Export"));
	const limit = Math.max(1, Math.round(Number(settings.limitOutputToFirst)));
	const channels = track.channels.map((_, channel) =>
		audibleSamples(track, channel, [start, end]).subarray(0, limit),
	);
	const linear = settings.measurementScale === "linear";
	const value = (sample: number) => written(linear ? sample : 20 * Math.log10(Math.abs(sample)));
	const index = indexOf(settings.index, (i) => start + i / track.sampleRate);
	const line = (i: number, values: number[]) => index(i) + values.map(value).join("\t");
	const lines = laidOut(channels, settings.channelLayoutForStereo, line);
	return `${[...headerLines(track, channels, settings), ...lines].join("\n")}\n`;
}
addSaveFormat("sample-data", (options) => ({
	name: String(options.name ?? "sample-data.txt"),
	bytes: new TextEncoder().encode(sampleDataText(options)),
}));

/** Samples of a text file, one value per line, -1 to 1; a bad line throws naming it, or is silence with `zero`. */
function sampleValues(text: string, zero: boolean): Float32Array {
	const values = text.split(/\r?\n/).flatMap((line, i) => {
		const value = Number(line);
		if (line.trim() === "") return [];
		if (Math.abs(value) <= 1) return [value];
		if (zero) return [0];
		throw new Error(`Sample Data Import cannot read line ${i + 1}: ${line.trim()}`);
	});
	return Float32Array.from(values);
}
function importSampleData({ files = chosen, invalidDataHandling, preview }: Args): void {
	const [file] = files as HeadlessFile[];
	if (preview === true) return;
	if (file === undefined) throw new Error("Choose a text file of sample values to import.");
	const samples = sampleValues(
		new TextDecoder().decode(file.bytes),
		invalidDataHandling === "zero",
	);
	const name = trackName(file.name);
	addTrack(name, project.rate, [samples]);
	pushState(`Imported sample data from '${name}'`, "Sample Data Import");
}
const importCommand = command(
	"tools.sample-data-import",
	"Sample Data Import",
	undefined,
	importSampleData,
);
export const commands = [{ ...importCommand, enabled: () => transport.state !== "Playing" }];

/** Tools > Sample Data Export, which saves the text file, and Sample Data Import, which opens its dialog. */
export function sampleDataItems(openware: Openware): Command[] {
	const save = async (settings: Args) => {
		const file = await interfaceSession().save({ ...settings, format: "sample-data" });
		await openware.files.save({ name: file.name, data: file.bytes, type: "text/plain" });
	};
	const choose = (files: HeadlessFile[]) => {
		chosen = files;
		setDialogFor(importDialog);
	};
	return [
		{ name: "Sample Data Export", run: () => setDialogFor({ ...exportDialog, apply: save }) },
		{ name: "Sample Data Import", run: () => chooseFiles(".txt", choose) },
	];
}
