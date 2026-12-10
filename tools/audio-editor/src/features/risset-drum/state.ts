import { atPeak, generatorCommand } from "../../model/generator.ts";

/** The drum's inharmonic partials: each one's frequency as a multiple of Frequency, and its level. */
const PARTIALS = [
	[1, 1],
	[1.6, 0.5],
	[2.2, 0.25],
	[2.3, 0.25],
];
/** How far the drum falls by the end of Decay: to a thousandth. */
const FALL = Math.log(1000);
/** Risset Drum, which generates inharmonic partials and a band of noise falling away over Decay, which sets its Duration. */
export const rissetDrumCommand = generatorCommand({
	id: "generate.risset-drum",
	name: "Risset Drum",
	fields: [
		{ arg: "frequency", label: "Frequency (Hz)", min: 50, max: 2000, slider: true },
		{ arg: "decay", label: "Decay (seconds)", min: 0.1, max: 60, step: 0.01, slider: true },
		{ arg: "centerFrequencyOfNoise", label: "Center frequency of noise (Hz)", min: 100, max: 5000 },
		{ arg: "widthOfNoiseBand", label: "Width of noise band (Hz)", min: 10, max: 1000 },
		{
			arg: "amountOfNoiseInMix",
			label: "Amount of noise in mix (percent)",
			min: 0,
			max: 100,
			slider: true,
		},
		{ arg: "amplitude", label: "Amplitude (0 - 1)", min: 0, max: 1, step: 0.01, slider: true },
	],
	defaults: {
		frequency: 100,
		decay: 2,
		centerFrequencyOfNoise: 500,
		widthOfNoiseBand: 400,
		amountOfNoiseInMix: 25,
		amplitude: 0.8,
	},
	settings: (values) => ({ ...values, duration: Number(values.decay) }),
	process: ([silence = new Float32Array()], settings, rate) => {
		const [hz, share] = [Number(settings.frequency), Number(settings.amountOfNoiseInMix) / 100];
		// White noise through a one-pole low-pass half the band's width, brought back to its level and moved up to the band's centre.
		const smoothing = 1 - Math.exp((-Math.PI * Number(settings.widthOfNoiseBand)) / rate);
		const [gain, centre] = [
			Math.sqrt((2 - smoothing) / smoothing),
			Number(settings.centerFrequencyOfNoise),
		];
		let band = 0;
		const drum = silence.map((_, i) => {
			band += smoothing * (Math.random() * 2 - 1 - band);
			const phase = (2 * Math.PI * i) / rate;
			const tone = PARTIALS.reduce(
				(sum, [ratio = 0, level = 0]) => sum + level * Math.sin(phase * hz * ratio),
				0,
			);
			const noise = gain * band * Math.sin(phase * centre);
			return Math.exp((-FALL * i) / silence.length) * ((1 - share) * tone + share * noise);
		});
		return [atPeak(drum, Number(settings.amplitude))];
	},
});
