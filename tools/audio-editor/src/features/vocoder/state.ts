import type { Args } from "../../model/command.ts";
import { choiceField, effectCommand, filtered, sliderField } from "../../model/effect.ts";
import { isAudio, project } from "../../model/project.ts";

const [LOWEST, HIGHEST] = [20, 20000];

function vocoderBands(count: number, rate: number): { frequency: number; q: number }[] {
	const octaves = Math.log2(HIGHEST / LOWEST) / count;
	const ratio = 2 ** octaves;
	const q = Math.sqrt(ratio) / (ratio - 1);
	return Array.from({ length: count }, (_, i) => ({
		frequency: LOWEST * 2 ** ((i + 0.5) * octaves),
		q,
	})).filter(({ frequency }) => frequency < rate / 2);
}

const NEEDS_STEREO =
	"Vocoder needs a stereo track, with the voice in the left channel and the carrier in the right.";
const FOLLOWER_QS = [0.5098, 0.6013, 0.9, 2.5629];

function bandPass(hz: number, q: number, rate: number): number[] {
	const w = (2 * Math.PI * hz) / rate;
	const alpha = Math.sin(w) / (2 * q);
	return [alpha, 0, -alpha, -2 * Math.cos(w), 1 - alpha].map((each) => each / (1 + alpha));
}

function lowPass(hz: number, q: number, rate: number): number[] {
	const w = (2 * Math.PI * hz) / rate;
	const [cos, alpha] = [Math.cos(w), Math.sin(w) / (2 * q)];
	return [(1 - cos) / 2, 1 - cos, (1 - cos) / 2, -2 * cos, 1 - alpha].map(
		(each) => each / (1 + alpha),
	);
}

function carrierOf(right: Float32Array, settings: Args, rate: number): Float32Array {
	const [wave, noise, needles] = [
		settings.amplitudeOfCarrierWave,
		settings.amplitudeOfWhiteNoise,
		settings.amplitudeOfRadarNeedles,
	].map((percent) => Number(percent) / 100);
	const period = Math.max(1, Math.round(rate / Number(settings.frequencyOfRadarNeedles)));
	return right.map(
		(x, i) =>
			(wave ?? 0) * x +
			(noise ?? 0) * (Math.random() * 2 - 1) +
			(i % period === 0 ? (needles ?? 0) : 0),
	);
}

function vocode(
	voice: Float32Array,
	carrier: Float32Array,
	settings: Args,
	rate: number,
): Float32Array {
	const out = new Float32Array(voice.length);
	for (const { frequency, q } of vocoderBands(Number(settings.numberOfVocoderBands), rate)) {
		const band = filtered(voice, bandPass(frequency, q, rate)).map(Math.abs);
		const cutoff = frequency / Number(settings.distance);
		const level = FOLLOWER_QS.reduce(
			(sound, each) => filtered(sound, lowPass(cutoff, each, rate)),
			band,
		);
		const shaped = filtered(
			carrier.map((x, i) => x * (level[i] ?? 0)),
			bandPass(frequency, q, rate),
		);
		shaped.forEach((x, i) => {
			out[i] = (out[i] ?? 0) + x;
		});
	}
	return out;
}

export const vocoderCommand = effectCommand({
	id: "effect.vocoder",
	name: "Vocoder",
	fields: [
		sliderField("distance", "Distance", [1, 120, 1]),
		choiceField("outputChoice", "Output choice", ["Both Channels", "Right Only"]),
		sliderField("numberOfVocoderBands", "Number of vocoder bands", [10, 240, 1]),
		sliderField("amplitudeOfCarrierWave", "Amplitude of carrier wave (percent)", [0, 100, 1]),
		sliderField("amplitudeOfWhiteNoise", "Amplitude of white noise (percent)", [0, 100, 1]),
		sliderField("amplitudeOfRadarNeedles", "Amplitude of Radar Needles (percent)", [0, 100, 1]),
		sliderField("frequencyOfRadarNeedles", "Frequency of Radar Needles (Hz)", [1, 100, 1]),
	],
	defaults: {
		...{ distance: 20, outputChoice: "both-channels", numberOfVocoderBands: 40 },
		...{ amplitudeOfCarrierWave: 100, amplitudeOfWhiteNoise: 0 },
		...{ amplitudeOfRadarNeedles: 0, frequencyOfRadarNeedles: 30 },
	},
	refusal: () =>
		project.tracks.some((track) => track.selected && isAudio(track) && track.channels.length === 2)
			? undefined
			: NEEDS_STEREO,
	process: (channels, settings, rate) => {
		const [voice, right] = channels;
		if (voice === undefined || right === undefined) return channels;
		const vocoded = vocode(voice, carrierOf(right, settings, rate), settings, rate);
		return [settings.outputChoice === "right-only" ? voice : vocoded, vocoded];
	},
});
