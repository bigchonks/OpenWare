import type { AudioSpectrogram, AudioSpectrogramSettings } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import {
	type Args,
	type Command,
	trackChoices,
	trackCommand,
	trackItem,
} from "../../model/command.ts";
import { audibleSamples, project, setProject, type Track } from "../../model/project.ts";
import {
	frequencyAt,
	SCALES,
	SPECTROGRAM_DEFAULTS,
	shareAt,
	spectrogramBand,
	spectrogramOf,
	spectrogramProblem,
} from "../../model/spectrogram.ts";
import { framePower } from "./logic/frame-power.ts";
import { rowLevels } from "./logic/row-levels.ts";

/** The track whose Spectrogram Settings dialog is open, or undefined while it is closed. */
export const [settingsFor, setSettingsFor] = createSignal<Track>();

/** The height in pixels of a clip's title bar, above its waveform or spectrogram. */
const TITLE_HEIGHT = 20;
/** How many windows across the visible time track.spectrogram averages. */
const FRAMES = 32;

const changeTrack = (track: Track, fields: Partial<Track>) =>
	setProject("tracks", (each) => each.id === track.id, fields);

/** Shows a track as a waveform or as a spectrogram, turning Multi-view off. */
const viewCommand = trackCommand("track.view", "View", (track, { view }) =>
	changeTrack(track, { view: view === "spectrogram" ? "spectrogram" : undefined }),
);
/** Shows a track's waveform above its spectrogram, or stops; left out, `on` flips it. */
const multiViewCommand = trackCommand("track.multi-view", "Multi-view", (track, { on }) => {
	const multi = typeof on === "boolean" ? on : track.view !== "multi";
	changeTrack(track, { view: multi ? "multi" : undefined });
});
/** Sets the settings `args` names of a track's spectrogram, keeping the others; its scale shows Min to Max Frequency again. */
const settingsCommand = trackCommand(
	"track.spectrogram-settings",
	"Spectrogram Settings",
	(track, args: Args) => {
		const current = spectrogramOf(track);
		const settings = Object.fromEntries(
			Object.entries(SPECTROGRAM_DEFAULTS).map(([key, value]) => {
				const given = args[key] ?? current[key as keyof AudioSpectrogramSettings];
				return [key, typeof value === "number" ? Number(given) : String(given)];
			}),
		) as unknown as AudioSpectrogramSettings;
		const problem = spectrogramProblem(settings);
		if (problem !== undefined) throw new Error(problem);
		changeTrack(track, { spectrogram: settings, band: undefined });
	},
);

/** The level in dB of each of `rows` pixel rows of `track`'s spectrogram, from the bottom up, around the samples `centres` of `samples`, averaged. */
export function levelsAround(track: Track, samples: Float32Array, centres: number[], rows: number) {
	const settings = spectrogramOf(track);
	const band = spectrogramBand(track);
	const binHz = track.sampleRate / (settings.windowSize * settings.zeroPaddingFactor);
	const edge = (share: number) => frequencyAt(settings.scale, band, share);
	return rowLevels(framePower(samples, centres, settings), binHz, rows, [edge, settings.highBoost]);
}

/** What `track`'s spectrogram draws: its scale's ends, and each channel's row levels averaged across the visible time. Its rows fill the track below the title bars, shared by its channels and, in Multi-view, with the waveform. */
const spectrogramCommand = trackCommand(
	"track.spectrogram",
	"Spectrogram",
	(track): AudioSpectrogram => {
		const share = track.view === "multi" ? 1 - (track.split ?? 0.5) : 1;
		const rows = Math.max(
			1,
			Math.round(((track.height - TITLE_HEIGHT) * share) / track.channels.length),
		);
		const pad = spectrogramOf(track).windowSize;
		const [first = 0, last = 0] = [project.view.start, project.view.end].map((time) =>
			Math.round(time * track.sampleRate),
		);
		const centres = Array.from(
			{ length: FRAMES },
			(_, i) => pad + ((i + 0.5) / FRAMES) * (last - first),
		);
		const span = [(first - pad) / track.sampleRate, (last + pad) / track.sampleRate];
		const [bottom = 0, top = 0] = spectrogramBand(track);
		return {
			scale: { bottom, top },
			channels: track.channels.map((_, channel) =>
				levelsAround(track, audibleSamples(track, channel, span), centres, rows),
			),
		};
	},
);

/** The band from 0 Hz, or 1 Hz on a scale without 0, to half `track`'s rate. */
const fullBand = (track: Track) => spectrogramBand({ ...track, band: [0, track.sampleRate] });
/** Zooms `track`'s spectrogram scale to show from `low` to `high`, as shares of the band it shows now. */
export function zoomBetween(track: Track, [low = 0, high = 1]: number[]) {
	const { scale } = spectrogramOf(track);
	const band = [low, high]
		.sort((a, b) => a - b)
		.map((share) => frequencyAt(scale, spectrogramBand(track), share));
	changeTrack(track, { band });
}
/** Zooms `track`'s spectrogram scale `factor` times as tall about its middle, within the full band. */
export function zoomBy(track: Track, factor: number) {
	const { scale } = spectrogramOf(track);
	const full = fullBand(track);
	const [low = 0, high = 1] = spectrogramBand(track).map((hz) => shareAt(scale, full, hz));
	const [middle, half] = [(low + high) / 2, ((high - low) * factor) / 2];
	const within = (share: number) => frequencyAt(scale, full, Math.min(1, Math.max(0, share)));
	changeTrack(track, { band: [within(middle - half), within(middle + half)] });
}

/** The menu of a spectrogram's vertical scale: its scale kinds, then its zooms. */
export const spectrogramScaleMenu = (track: Track): Command[] => [
	...trackChoices(track, settingsCommand, ["scale", () => spectrogramOf(track).scale], SCALES)
		.items,
	{ name: "Zoom In", run: () => zoomBy(track, 0.5) },
	{ name: "Zoom Out", run: () => zoomBy(track, 2) },
	{ name: "Zoom to Fit", run: () => changeTrack(track, { band: fullBand(track) }) },
	{ name: "Reset Zoom", run: () => changeTrack(track, { band: undefined }) },
];

/** The view items of an audio track's Track menu: Multi-view, Waveform and Spectrogram, and Spectrogram Settings. */
export const viewItems = (track: Track): Command[] => [
	{ ...trackItem(track, multiViewCommand), checked: () => track.view === "multi" },
	...trackChoices(
		track,
		viewCommand,
		["view", () => track.view ?? "waveform"],
		[
			["waveform", "Waveform"],
			["spectrogram", "Spectrogram"],
		],
	).items,
	{ name: "Spectrogram Settings", run: () => setSettingsFor(track) },
];

export const commands: Command[] = [
	viewCommand,
	multiViewCommand,
	settingsCommand,
	spectrogramCommand,
];
