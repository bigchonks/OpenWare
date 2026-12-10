import { generatorCommand, oscillate, waveformField } from "../../model/generator.ts";

/** Tone, which generates a steady tone of a waveform, frequency and peak amplitude. */
export const toneCommand = generatorCommand({
	id: "generate.tone",
	name: "Tone",
	fields: [
		waveformField,
		{ arg: "frequency", label: "Frequency (Hz)", min: 1, max: 22050 },
		{ arg: "amplitude", label: "Amplitude (0-1)", min: 0, max: 1, step: 0.01 },
	],
	defaults: { waveform: "sine", frequency: 440, amplitude: 0.8 },
	process: ([silence = new Float32Array()], settings, rate) => {
		const { waveform, frequency, amplitude } = settings;
		const length = silence.length;
		return [
			oscillate(
				{ waveform, length, rate },
				() => Number(frequency),
				() => Number(amplitude),
			),
		];
	},
});
