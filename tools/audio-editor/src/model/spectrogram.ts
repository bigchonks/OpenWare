import type { AudioSpectrogramSettings } from "@openware/tool-sdk/headless";
import { project, type Track } from "./project.ts";

export type SpectrogramScale = AudioSpectrogramSettings["scale"];

/** Spectrogram Settings as a new track has them. */
export const SPECTROGRAM_DEFAULTS: AudioSpectrogramSettings = {
	scale: "mel",
	minFrequency: 0,
	maxFrequency: 20000,
	gain: 20,
	range: 80,
	highBoost: 0,
	scheme: "color-roseus",
	algorithm: "frequencies",
	windowSize: 2048,
	windowType: "hann",
	zeroPaddingFactor: 2,
};

/** The options of each Spectrogram Settings combobox: a value and its label. */
export type Options = [string, string][];
export const SCALES: Options = [
	["linear", "Linear"],
	["logarithmic", "Logarithmic"],
	["mel", "Mel"],
	["bark", "Bark"],
	["erb", "ERB"],
	["period", "Period"],
];
export const SCHEMES: Options = [
	["color-roseus", "Color (Roseus)"],
	["color-classic", "Color (classic)"],
	["grayscale", "Grayscale"],
	["inverse-grayscale", "Inverse grayscale"],
];
export const ALGORITHMS: Options = [
	["frequencies", "Frequencies"],
	["reassignment", "Reassignment"],
	["pitch-eac", "Pitch (EAC)"],
];
export const WINDOW_TYPES: Options = [
	...["Rectangular", "Bartlett", "Hamming", "Hann", "Blackman", "Blackman-Harris", "Welch"],
].map((name) => [name.toLowerCase(), name]);
/** Window size from 8 to 32768, and Zero padding factor from 1 to 16, in powers of 2. */
export const WINDOW_SIZES = Array.from({ length: 13 }, (_, i) => 2 ** (i + 3));
export const PADDINGS = [1, 2, 4, 8, 16];

const known = (options: Options, value: unknown) => options.some(([id]) => id === value);
const powerOfTwo = (value: number, most: number) =>
	Number.isInteger(Math.log2(value)) && value >= 1 && value <= most;
/** What is wrong with `settings`, or undefined when Spectrogram Settings allows them. */
export function spectrogramProblem(settings: AudioSpectrogramSettings): string | undefined {
	const { minFrequency, maxFrequency, range, windowSize, zeroPaddingFactor } = settings;
	const problems: [boolean, string][] = [
		[
			!(minFrequency >= 0 && maxFrequency > minFrequency),
			"Minimum frequency must be at least 0 Hz and below maximum frequency.",
		],
		[!(range > 0), "The range must be more than 0 dB."],
		[
			!powerOfTwo(windowSize, 32768) || windowSize < 8,
			"Window size must be a power of 2 from 8 to 32768.",
		],
		[!powerOfTwo(zeroPaddingFactor, 16), "Zero padding factor must be 1, 2, 4, 8 or 16."],
		[
			!known(SCALES, settings.scale) || !known(SCHEMES, settings.scheme),
			"There is no such scale or scheme.",
		],
		[
			!known(ALGORITHMS, settings.algorithm) || !known(WINDOW_TYPES, settings.windowType),
			"There is no such algorithm or window type.",
		],
	];
	return problems.find(([wrong]) => wrong)?.[1];
}

/** A track's Spectrogram Settings. */
export const spectrogramOf = (track: Track): AudioSpectrogramSettings => ({
	...SPECTROGRAM_DEFAULTS,
	...track.spectrogram,
});

/** Each scale's position for a frequency in Hz, and the frequency at a position. */
const POSITIONS: Record<SpectrogramScale, ((value: number) => number)[]> = {
	linear: [(hz) => hz, (at) => at],
	logarithmic: [Math.log, Math.exp],
	mel: [(hz) => 2595 * Math.log10(1 + hz / 700), (at) => 700 * (10 ** (at / 2595) - 1)],
	bark: [(hz) => (26.81 * hz) / (1960 + hz) - 0.53, (at) => (1960 * (at + 0.53)) / (26.28 - at)],
	erb: [(hz) => 21.4 * Math.log10(1 + 0.00437 * hz), (at) => (10 ** (at / 21.4) - 1) / 0.00437],
	period: [(hz) => -1 / hz, (at) => -1 / at],
};

/** The frequencies in Hz at the bottom and top of a track's spectrogram scale: the band it is zoomed to, else Min to Max Frequency, below half its rate and above 0 Hz where the scale has no 0. */
export function spectrogramBand(track: Track): number[] {
	const { scale, minFrequency, maxFrequency } = spectrogramOf(track);
	const [low = minFrequency, high = maxFrequency] = track.band ?? [];
	const top = Math.min(high, track.sampleRate / 2);
	const floor = scale === "logarithmic" || scale === "period" ? 1 : 0;
	return [Math.min(Math.max(floor, low), top - 1), top];
}

/** The frequency `share` of the way up a scale of kind `scale` from `bottom` to `top` Hz. */
export function frequencyAt(
	scale: SpectrogramScale,
	[bottom = 0, top = 1]: number[],
	share: number,
) {
	const [position = Math.log, frequency = Math.exp] = POSITIONS[scale];
	return frequency(position(bottom) + share * (position(top) - position(bottom)));
}

/** How far up a scale of kind `scale` from `bottom` to `top` Hz the frequency `hz` lies, from 0 to 1 between them. */
export function shareAt(scale: SpectrogramScale, [bottom = 0, top = 1]: number[], hz: number) {
	const [position = Math.log] = POSITIONS[scale];
	return (position(hz) - position(bottom)) / (position(top) - position(bottom));
}

/** Where the selected frequencies lie up `track`'s spectrogram, from 0 at the bottom to 1 at the top: the low edge, the high edge and their geometric middle; undefined while none are selected. An edge not set lies at that end of the scale. */
export function selectedShares(track: Track): number[] | undefined {
	const { low, high } = project.selection;
	if (low === undefined && high === undefined) return undefined;
	const { scale } = spectrogramOf(track);
	const band = spectrogramBand(track);
	const [bottom = 0, top = 1] = [low ?? band[0], high ?? band[1]];
	return [bottom, top, Math.sqrt(bottom * top)].map((hz) =>
		Math.min(1, Math.max(0, shareAt(scale, band, hz) || 0)),
	);
}
