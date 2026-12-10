import { type Args, type Command, interfaceSession, type Submenu } from "../../model/command.ts";
import {
	type EffectField,
	effectCommand,
	effectItem,
	filtered,
	setNotice,
	shelfSection,
} from "../../model/effect.ts";
import { project, reportProblem } from "../../model/project.ts";
import { withoutBand } from "./logic/without-band.ts";

/** What each spectral tool says when no frequencies are selected. */
const NO_BAND =
	"Make a spectral selection first: drag in a track's spectrogram, or type frequencies into the Spectral Selection toolbar, then try again.";
const noBand = () => project.selection.low === undefined && project.selection.high === undefined;
const refusal = () => (noBand() ? NO_BAND : undefined);
/** The edges of the selected frequencies in Hz, from 0 Hz or up to half `rate` where one is not set. */
const edges = (rate: number) => [project.selection.low ?? 0, project.selection.high ?? rate / 2];
const GAIN: EffectField[] = [{ arg: "gain", label: "Gain (dB)", min: -24, max: 24, step: 0.1 }];

/** The angle per sample of `hz` at `rate`, kept between 1 Hz and just below half the rate. */
const angle = (hz: number, rate: number) =>
	(2 * Math.PI * Math.min(Math.max(hz, 1), rate * 0.49)) / rate;
/** A filter section with the feed-forward coefficients `b` at the angle `w` and quality `q`, divided by a0. */
function section(b: number[], w: number, q: number): number[] {
	const alpha = Math.sin(w) / (2 * q);
	return [...b, -2 * Math.cos(w), 1 - alpha].map((each) => each / (1 + alpha));
}
/** The quality of each section of an eighth-order Butterworth filter. */
const BUTTERWORTH = [0.5098, 0.6013, 0.9, 2.5629];
/** An eighth-order filter keeping the frequencies below `hz`, or above it unless `below`. */
function passSections(hz: number, rate: number, below: boolean): number[][] {
	const [w, sign] = [angle(hz, rate), below ? 1 : -1];
	const edge = (1 - sign * Math.cos(w)) / 2;
	return BUTTERWORTH.map((q) => section([edge, 2 * sign * edge, edge], w, q));
}
/** A filter section changing the frequencies within `octaves` around `hz` by `gain` dB. */
function bandSection(hz: number, octaves: number, gain: number, rate: number): number[] {
	const w = angle(hz, rate);
	const [a, turn] = [10 ** (gain / 40), -2 * Math.cos(w)];
	const alpha = Math.sin(w) * Math.sinh((Math.LN2 / 2) * octaves * (w / Math.sin(w)));
	const coefficients = [1 + alpha * a, turn, 1 - alpha * a, turn, 1 - alpha / a];
	return coefficients.map((each) => each / (1 + alpha / a));
}
/** The middle of the selected frequencies, where their geometric mean lies, and their width in octaves. */
function middle(rate: number): number[] {
	const [low = 0, high = 0] = edges(rate).map((hz) => Math.max(hz, 1));
	return [Math.sqrt(low * high), Math.log2(high / low)];
}
/** A notch at the middle of the selected frequencies as wide as they are, else a filter keeping what lies above the low edge or below the high edge. */
function multiToolSections(rate: number): number[][] {
	const { low, high } = project.selection;
	if (low === undefined || high === undefined)
		return passSections(low ?? high ?? 0, rate, low === undefined);
	const [centre = 1] = middle(rate);
	const w = angle(centre, rate);
	return [section([1, -2 * Math.cos(w), 1], w, centre / (high - low || 1))];
}
/** Shelves changing the frequencies below the low edge and above the high edge by `gain` dB. */
const shelfSections = (rate: number, gain: number) =>
	[project.selection.low, project.selection.high].flatMap((hz, i) =>
		hz === undefined ? [] : [shelfSection(i === 1, hz, gain, rate)],
	);
/** An effect's process running each channel through the sections `sectionsFor` gives for its settings at the track's rate. */
const filteredBy =
	(sectionsFor: (rate: number, settings: Args) => number[][]) =>
	(channels: Float32Array[], settings: Args, rate: number) =>
		channels.map((samples) => sectionsFor(rate, settings).reduce(filtered, samples));

export const commands = [
	effectCommand({
		id: "effect.spectral-delete",
		name: "Spectral Delete",
		refusal,
		process: (channels, _, rate) =>
			channels.map((samples) => withoutBand(samples, rate, edges(rate))),
	}),
	effectCommand({
		id: "effect.spectral-multi-tool",
		name: "Spectral Edit Multi Tool",
		refusal,
		process: filteredBy(multiToolSections),
	}),
	effectCommand({
		id: "effect.spectral-parametric-eq",
		name: "Spectral Edit Parametric EQ",
		fields: GAIN,
		defaults: { gain: 0 },
		refusal,
		process: filteredBy((rate, { gain }) => {
			const [centre = 1, octaves = 1] = middle(rate);
			return [bandSection(centre, octaves, Number(gain), rate)];
		}),
	}),
	effectCommand({
		id: "effect.spectral-shelves",
		name: "Spectral Edit Shelves",
		fields: GAIN,
		defaults: { gain: 0 },
		refusal,
		process: filteredBy((rate, { gain }) => shelfSections(rate, Number(gain))),
	}),
];

/** The Effect > Spectral Tools item of `applying`, as effectItem makes it; with no frequencies selected it runs the command, which refuses, and shows why in the Spectral Tools message. */
function spectralItem(applying: Command): Command {
	const item = effectItem(applying);
	const refuse = () =>
		interfaceSession()
			.run(String(applying.id))
			.catch((error: unknown) => {
				reportProblem("");
				setNotice({
					title: "Spectral Tools",
					text: error instanceof Error ? error.message : NO_BAND,
				});
			});
	return { ...item, run: (args) => (noBand() ? refuse() : item.run(args)) };
}
export const spectralToolsMenu: Submenu = {
	name: "Spectral Tools",
	items: commands.map(spectralItem),
};
