import { generatorCommand } from "../../model/generator.ts";

/** The level the note has fallen to by its end with each fade-out type: cut off while still sounding, or faded away. */
const FINAL_LEVEL: Record<string, number> = { abrupt: 0.03, gradual: 0.001 };
/** The pluck's peak amplitude. */
const AMPLITUDE = 0.8;
/** Pluck, which generates a plucked string note by Karplus-Strong synthesis: a string plucked in its middle rings through a delay line that averages and damps it. */
export const pluckCommand = generatorCommand({
	id: "generate.pluck",
	name: "Pluck",
	fields: [
		{ arg: "pluckMidiPitch", label: "Pluck MIDI pitch", min: 1, max: 120, step: 1, slider: true },
		{
			arg: "fadeOutType",
			label: "Fade-out type",
			options: [
				["abrupt", "Abrupt"],
				["gradual", "Gradual"],
			],
		},
	],
	defaults: { pluckMidiPitch: 60, fadeOutType: "abrupt" },
	process: ([silence = new Float32Array()], settings, rate) => {
		const hz = 440 * 2 ** ((Number(settings.pluckMidiPitch) - 69) / 12);
		// Averaging each sample with the next shortens the loop by half a sample.
		const period = Math.max(2, Math.round(rate / hz + 0.5));
		const string = Float32Array.from(
			{ length: period },
			(_, i) => 1 - Math.abs((4 * i) / period - 2),
		);
		const final = FINAL_LEVEL[String(settings.fadeOutType)] ?? 0.03;
		const damping = final ** (1 / Math.max(1, (silence.length / rate) * hz));
		return [
			silence.map((_, i) => {
				const at = i % period;
				const sample = string[at] ?? 0;
				string[at] = (damping * (sample + (string[(at + 1) % period] ?? 0))) / 2;
				return AMPLITUDE * sample;
			}),
		];
	},
});
