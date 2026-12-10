import { atPeak, generatorCommand } from "../../model/generator.ts";

/** The one-pole filters whose outputs, with a share of the white noise, make it pink: each filter's pole and the share of white it takes, after Paul Kellet's economy filter. */
const PINK = [
	[0.99765, 0.099046],
	[0.963, 0.2965164],
	[0.57, 1.0526913],
];
/** The share of the white noise itself in pink noise. */
const PINK_WHITE = 0.1848;
/** How much of each white sample brown noise adds before it leaks back towards 0. */
const BROWN_STEP = 0.02;
/** `length` samples of white, pink or brownian noise, at no particular level. */
function noise(type: unknown, length: number): Float32Array {
	const poles = PINK.map(() => 0);
	let brown = 0;
	return Float32Array.from({ length }, () => {
		const white = Math.random() * 2 - 1;
		brown = (brown + BROWN_STEP * white) / (1 + BROWN_STEP);
		if (type === "brownian") return brown;
		if (type !== "pink") return white;
		PINK.forEach(([pole = 0, share = 0], i) => {
			poles[i] = pole * (poles[i] ?? 0) + share * white;
		});
		return poles.reduce((sum, each) => sum + each, PINK_WHITE * white);
	});
}
/** Noise, which generates white, pink or brownian noise peaking at an amplitude. */
export const noiseCommand = generatorCommand({
	id: "generate.noise",
	name: "Noise",
	fields: [
		{
			arg: "noiseType",
			label: "Noise type",
			options: [
				["white", "White"],
				["pink", "Pink"],
				["brownian", "Brownian"],
			],
		},
		{ arg: "amplitude", label: "Amplitude (0-1)", min: 0, max: 1, step: 0.01 },
	],
	defaults: { noiseType: "white", amplitude: 0.8 },
	process: ([silence = new Float32Array()], settings) => {
		return [atPeak(noise(settings.noiseType, silence.length), Number(settings.amplitude))];
	},
});
