import type { Args } from "../../model/command.ts";
import { choiceField, type EffectField, effectCommand, sliderField } from "../../model/effect.ts";
import { wahwah } from "./logic/wahwah.ts";

interface PhaserSettings {
	stages: number;
	dryWet: number;
	lfoFrequency: number;
	depth: number;
	feedback: number;
	outputGain: number;
	phase: number;
}

const LFO_SHAPE = 4;
const LFO_SKIP = 20;

function stageGain(angle: number, depth: number): number {
	const sweep = (1 + Math.cos(angle)) / 2;
	return 1 - (Math.expm1(sweep * LFO_SHAPE) / Math.expm1(LFO_SHAPE) / 255) * depth;
}

function phaser(samples: Float32Array, settings: PhaserSettings, rate: number): Float32Array {
	const held = new Float64Array(settings.stages);
	const step = (settings.lfoFrequency * 2 * Math.PI) / rate;
	const level = 10 ** (settings.outputGain / 20);
	let [gain, last, count] = [0, 0, 0];
	return samples.map((input) => {
		let wet = input + (last * settings.feedback) / 101;
		if (count++ % LFO_SKIP === 0) gain = stageGain(count * step + settings.phase, settings.depth);
		for (let stage = 0; stage < held.length; stage++) {
			const before = held[stage] ?? 0;
			const after = gain * before + wet;
			held[stage] = after;
			wet = before - gain * after;
		}
		last = wet;
		return (level * (wet * settings.dryWet + input * (255 - settings.dryWet))) / 255;
	});
}

interface TremoloSettings {
	waveformType: string;
	startingPhase: number;
	wetLevel: number;
	frequency: number;
}

const fraction = (turns: number) => turns - Math.floor(turns);
const WAVEFORMS: Record<string, (turns: number) => number> = {
	sine: (turns) => Math.sin(2 * Math.PI * turns),
	triangle: (turns) => 4 * Math.abs(fraction(turns + 0.75) - 0.5) - 1,
	sawtooth: (turns) => 2 * fraction(turns + 0.5) - 1,
	"inverse-sawtooth": (turns) => 1 - 2 * fraction(turns + 0.5),
	square: (turns) => (fraction(turns) < 0.5 ? 1 : -1),
};

function tremolo(samples: Float32Array, settings: TremoloSettings, rate: number): Float32Array {
	const wave = WAVEFORMS[settings.waveformType] ?? WAVEFORMS.sine ?? Math.sin;
	const wet = settings.wetLevel / 200;
	const start = settings.startingPhase / 360;
	return samples.map((x, i) => x * (1 - wet + wet * wave(start + (i * settings.frequency) / rate)));
}

const numbers = <Key extends string>(settings: Args, defaults: Record<Key, number>) =>
	Object.fromEntries(Object.keys(defaults).map((key) => [key, Number(settings[key])])) as Record<
		Key,
		number
	>;
const startPhase = (degrees: unknown, channel: number) =>
	(Number(degrees) * Math.PI) / 180 + (channel === 1 ? Math.PI : 0);
const lfoProcess =
	<Key extends string>(
		defaults: Record<Key, number>,
		algorithm: (
			samples: Float32Array,
			settings: Record<NoInfer<Key> | "phase", number>,
			rate: number,
		) => Float32Array,
	) =>
	(channels: Float32Array[], settings: Args, rate: number) =>
		channels.map((samples, channel) => {
			const phase = startPhase(settings.lfoStartPhase, channel);
			return algorithm(samples, { ...numbers(settings, defaults), phase }, rate);
		});
const gainField = sliderField("outputGain", "Output gain (dB)", [-30, 30, 0.1]);
const lfoFields = (lowest: number): EffectField[] => [
	sliderField("lfoFrequency", "LFO Frequency (Hz)", [lowest, 4, 0.001]),
	sliderField("lfoStartPhase", "LFO Start Phase (deg.)", [0, 360, 1]),
];

const PHASER = {
	...{ stages: 2, dryWet: 128, lfoFrequency: 0.4, lfoStartPhase: 0 },
	...{ depth: 100, feedback: 0, outputGain: -6 },
};
export const phaserCommand = effectCommand({
	id: "effect.phaser",
	name: "Phaser",
	fields: [
		sliderField("stages", "Stages", [2, 24, 1]),
		sliderField("dryWet", "Dry/Wet", [0, 255, 1]),
		...lfoFields(0.001),
		sliderField("depth", "Depth", [0, 255, 1]),
		sliderField("feedback", "Feedback (%)", [-100, 100, 1]),
		gainField,
	],
	defaults: PHASER,
	process: lfoProcess(PHASER, phaser),
});

const TREMOLO = { startingPhase: 0, wetLevel: 40, frequency: 4 };
export const tremoloCommand = effectCommand({
	id: "effect.tremolo",
	name: "Tremolo",
	fields: [
		choiceField("waveformType", "Waveform type", [
			"Sine",
			"Triangle",
			"Sawtooth",
			"Inverse Sawtooth",
			"Square",
		]),
		sliderField("startingPhase", "Starting phase (degrees)", [-180, 180, 1]),
		sliderField("wetLevel", "Wet level (percent)", [1, 100, 1]),
		{ arg: "frequency", label: "Frequency (Hz)", min: 0.001, step: 0.001, slider: true },
	],
	defaults: { waveformType: "sine", ...TREMOLO },
	process: (channels, settings, rate) => {
		const waveformType = String(settings.waveformType);
		return channels.map((samples) =>
			tremolo(samples, { waveformType, ...numbers(settings, TREMOLO) }, rate),
		);
	},
});

const WAHWAH = {
	...{ lfoFrequency: 1.5, lfoStartPhase: 0, depth: 70, resonance: 2.5 },
	...{ wahFrequencyOffset: 30, outputGain: -6 },
};
export const wahwahCommand = effectCommand({
	id: "effect.wahwah",
	name: "Wahwah",
	fields: [
		...lfoFields(0.1),
		sliderField("depth", "Depth (%)", [0, 100, 1]),
		sliderField("resonance", "Resonance", [0.1, 10, 0.1]),
		sliderField("wahFrequencyOffset", "Wah Frequency Offset (%)", [0, 100, 1]),
		gainField,
	],
	defaults: WAHWAH,
	process: lfoProcess(WAHWAH, wahwah),
});

export const commands = [phaserCommand, tremoloCommand, wahwahCommand];
