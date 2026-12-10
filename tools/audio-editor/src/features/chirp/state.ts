import { generatorCommand, oscillate, waveformField } from "../../model/generator.ts";

/** The value `at` of the way from `from` to `to`, in a straight line or, when `logarithmic` and both are above 0, by equal ratios. */
function between(from: number, to: number, at: number, logarithmic: boolean): number {
	return logarithmic && from > 0 && to > 0 ? from * (to / from) ** at : from + (to - from) * at;
}
/** Chirp, which generates a tone sweeping from one frequency and amplitude to another. */
export const chirpCommand = generatorCommand({
	id: "generate.chirp",
	name: "Chirp",
	fields: [
		waveformField,
		{ arg: "frequencyStart", label: "Frequency (Hz) start", min: 1, max: 22050 },
		{ arg: "frequencyEnd", label: "Frequency (Hz) end", min: 1, max: 22050 },
		{ arg: "amplitudeStart", label: "Amplitude (0-1) start", min: 0, max: 1, step: 0.01 },
		{ arg: "amplitudeEnd", label: "Amplitude (0-1) end", min: 0, max: 1, step: 0.01 },
		{
			arg: "interpolation",
			label: "Interpolation",
			options: [
				["linear", "Linear"],
				["logarithmic", "Logarithmic"],
			],
		},
	],
	defaults: {
		waveform: "sine",
		frequencyStart: 440,
		frequencyEnd: 1320,
		amplitudeStart: 0.8,
		amplitudeEnd: 0.1,
		interpolation: "linear",
	},
	process: ([silence = new Float32Array()], settings, rate) => {
		const log = settings.interpolation === "logarithmic";
		const [f0, f1, a0, a1] = [
			"frequencyStart",
			"frequencyEnd",
			"amplitudeStart",
			"amplitudeEnd",
		].map((arg) => Number(settings[arg]));
		const sweep = { waveform: settings.waveform, length: silence.length, rate };
		return [
			oscillate(
				sweep,
				(at) => between(f0 ?? 0, f1 ?? 0, at, log),
				(at) => between(a0 ?? 0, a1 ?? 0, at, log),
			),
		];
	},
});
