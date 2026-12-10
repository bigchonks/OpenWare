import { type Args, command } from "../../model/command.ts";
import { effectCommand, noAudioMessage, sliderField } from "../../model/effect.ts";
import { project, type Track } from "../../model/project.ts";
import { onSessionStart } from "../../model/session-parts.ts";
import { fft } from "../../shared/fft.ts";

/** The frames analysed, in samples, a quarter frame apart, and the bands of each. */
const SIZE = 2048;
const HOP = SIZE / 4;
const BANDS = SIZE / 2 + 1;
/** A Hann window, whose square adds up to 1.5 at a quarter frame apart. */
const hann = (i: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE);
const WINDOW = Float64Array.from({ length: SIZE }, (_, i) => hann(i));
const NO_PROFILE =
	"Select a few seconds of just noise and choose Get Noise Profile first, so Noise Reduction knows what to filter out.";
/** The noise the profile describes: the average power of each band; it lasts for the session. */
let profile: Float64Array | undefined;
// A new session starts without a noise profile.
onSessionStart(() => {
	profile = undefined;
});
type Spectrum = { re: Float64Array; im: Float64Array };
/** The spectrum of the windowed frame of `samples` starting at `at`, silent outside them. */
function spectrum(samples: Float32Array, at: number): Spectrum {
	const [re, im] = [WINDOW.map((w, i) => w * (samples[at + i] ?? 0)), new Float64Array(SIZE)];
	fft(re, im);
	return { re, im };
}
const power = ({ re, im }: Spectrum, band: number) => (re[band] ?? 0) ** 2 + (im[band] ?? 0) ** 2;
/** The average power of each band over the whole frames of the channels, or the first frame of a short one. */
function profileOf(channels: Float32Array[]): Float64Array {
	const sum = new Float64Array(BANDS);
	let count = 0;
	for (const samples of channels) {
		for (let at = 0; at === 0 || at + SIZE <= samples.length; at += HOP, count++) {
			const frame = spectrum(samples, at);
			sum.forEach((total, band) => {
				sum[band] = total + power(frame, band);
			});
		}
	}
	return sum.map((total) => total / count);
}
/** The gain of each band of a frame: 1 where it is louder than `threshold`, else `floor`, averaged with `smoothing` bands each side without lowering any band. */
function gains(frame: Spectrum, threshold: Float64Array, floor: number, smoothing: number) {
	const raw = threshold.map((limit, band) => (power(frame, band) > limit ? 1 : floor));
	return raw.map((gain, band) => {
		const near = raw.subarray(Math.max(0, band - smoothing), band + smoothing + 1);
		return Math.max(gain, near.reduce((sum, each) => sum + each, 0) / near.length);
	});
}
/** The samples of a frame back from its spectrum with each band's gain in `kept` applied, or one less the gain for the residue. */
function resynthesised(frame: Spectrum, kept: Float64Array, residue: boolean): Float64Array {
	const gains = kept.map((gain) => (residue ? 1 - gain : gain));
	const gain = (bin: number) => gains[Math.min(bin, SIZE - bin)] ?? 1;
	const [re, im] = [frame.re, frame.im].map((part) => part.map((x, bin) => x * gain(bin)));
	if (re === undefined || im === undefined) return new Float64Array(SIZE);
	fft(re, im, true);
	return re;
}
/** `samples` with the noise of `noise` reduced as the settings say, or with only what that removes left as the residue. */
function reduced(samples: Float32Array, noise: Float64Array, settings: Args): Float32Array {
	const floor = 10 ** (-Number(settings.noiseReduction) / 20);
	const threshold = noise.map((each) => each * 10 ** (Number(settings.sensitivity) / 10));
	const residue = String(settings.residue) === "true";
	const out = new Float64Array(samples.length + 2 * SIZE);
	for (let at = HOP - SIZE; at < samples.length; at += HOP) {
		const frame = spectrum(samples, at);
		const kept = gains(frame, threshold, floor, Number(settings.frequencySmoothing));
		const back = resynthesised(frame, kept, residue);
		WINDOW.forEach((w, i) => {
			out[at + SIZE + i] = (out[at + SIZE + i] ?? 0) + ((back[i] ?? 0) * w) / SIZE / 1.5;
		});
	}
	return Float32Array.from(samples, (_, i) => out[i + SIZE] ?? 0);
}
/** The selected audio of a track, one array per channel. */
const selectedAudio = ({ channels, sampleRate: rate }: Track) => {
	const { start, end } = project.selection;
	return channels.map((samples) => samples.slice(Math.round(start * rate), Math.round(end * rate)));
};
/** Get Noise Profile, which learns the noise from the selected audio of the selected tracks. */
const profiling = command("effect.get-noise-profile", "Get Noise Profile", undefined, () => {
	const { start, end } = project.selection;
	const selected = project.tracks.filter((track) => track.selected);
	if (end <= start || selected.length === 0) throw new Error(noAudioMessage("Noise Reduction"));
	profile = profileOf(selected.flatMap(selectedAudio));
});
/** The Noise radio buttons, Reduce and Residue, and the values they give. */
const NOISE = Object.entries({ false: "Reduce", true: "Residue" });
/** Noise Reduction, which lowers the steady noise the noise profile describes in the selection. */
export const noiseReductionCommand = effectCommand({
	id: "effect.noise-reduction",
	name: "Noise Reduction",
	fields: [
		sliderField("noiseReduction", "Noise reduction (dB)", [0, 48, 1]),
		sliderField("sensitivity", "Sensitivity", [0.01, 24, 0.01]),
		sliderField("frequencySmoothing", "Frequency smoothing (bands)", [0, 12, 1]),
		{ arg: "residue", label: "Noise", options: NOISE, radio: true },
	],
	defaults: { noiseReduction: 6, sensitivity: 6, frequencySmoothing: 6, residue: false },
	actions: [profiling],
	process: (channels, settings) => {
		const noise = profile;
		if (noise === undefined) throw new Error(NO_PROFILE);
		return channels.map((samples) => reduced(samples, noise, settings));
	},
});
export const commands = [profiling, noiseReductionCommand];
