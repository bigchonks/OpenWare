import { createSignal } from "solid-js";
import type { Args, Command } from "../../model/command.ts";
import { noAudioMessage } from "../../model/effect.ts";
import { audibleSamples, isAudio, project } from "../../model/project.ts";
import { addSaveFormat } from "../../model/session-parts.ts";
import { type AnalysisOptions, frequencyAnalysis } from "./logic/frequency-analysis.ts";

export const ALGORITHMS = [
	"Spectrum",
	"Standard Autocorrelation",
	"Cuberoot Autocorrelation",
	"Enhanced Autocorrelation",
	"Cepstrum",
];
export const WINDOW_FUNCTIONS = [
	...["Rectangular window", "Bartlett window", "Hamming window", "Hann window"],
	...["Blackman window", "Blackman-Harris window", "Welch window"],
	...["Gaussian(a=2.5) window", "Gaussian(a=3.5) window", "Gaussian(a=4.5) window"],
];
export const SIZES = Array.from({ length: 11 }, (_, i) => 128 * 2 ** i);

const [spectrumOpen, setSpectrumOpen] = createSignal(false);

function selectedAudio(): { samples: Float32Array; rate: number } {
	const { start, end } = project.selection;
	const tracks = project.tracks.filter((track) => track.selected && isAudio(track));
	const rate = tracks[0]?.sampleRate ?? 0;
	if (end <= start || tracks.length === 0) throw new Error(noAudioMessage("Plot Spectrum"));
	if (tracks.some((track) => track.sampleRate !== rate))
		throw new Error("To plot the spectrum, all selected tracks must have the same sample rate.");
	const channels = tracks.flatMap((track) =>
		track.channels.map((_, channel) => audibleSamples(track, channel, [start, end])),
	);
	const sum = (i: number) => channels.reduce((total, channel) => total + (channel[i] ?? 0), 0);
	return { samples: (channels[0] ?? new Float32Array()).map((_, i) => sum(i)), rate };
}
/** Frequency Analysis points for the selected audio: frequency in Hz and level. */
export function plotted(options: AnalysisOptions): [number, number][] {
	if (!SIZES.includes(options.size))
		throw new Error("The Size is a power of 2 from 128 to 131072.");
	const { samples, rate } = selectedAudio();
	return frequencyAnalysis(samples, rate, options);
}
function spectrumText(args: Args): string {
	const algorithm = String(args.algorithm ?? "spectrum");
	const options = { algorithm, size: Number(args.size ?? 1024) };
	const points = plotted({ ...options, windowFunction: String(args.function ?? "hann-window") });
	const heading = algorithm === "spectrum" ? "Frequency (Hz)\tLevel (dB)" : "Frequency (Hz)\tLevel";
	const lines = points.map(([hz, level]) => `${hz.toFixed(6)}\t${level.toFixed(6)}`);
	return [heading, ...lines, ""].join("\n");
}
addSaveFormat("spectrum", (args) => ({
	name: String(args.name ?? "spectrum.txt"),
	bytes: new TextEncoder().encode(spectrumText(args)),
}));

export const plotSpectrumItem: Command = {
	name: "Plot Spectrum",
	run: () => setSpectrumOpen(true),
};
export { setSpectrumOpen, spectrumOpen };
