import { generatorCommand } from "../../model/generator.ts";

/** The keypad's rows and their lower tones, and its columns' higher tones, in Hz. */
const KEYPAD = ["123A", "456B", "789C", "*0#D"];
const ROW_TONES = [697, 770, 852, 941];
const COLUMN_TONES = [1209, 1336, 1477, 1633];
/** The letters on the keys 2 to 9 of a phone keypad. */
const LETTERS = ["abc", "def", "ghi", "jkl", "mno", "pqrs", "tuv", "wxyz"];
/** The two tones of a key of a DTMF sequence, a letter other than A to D dialling as on a phone keypad; none for a character that dials nothing. */
function keyTones(character: string): number[] {
	const upper = character.toUpperCase();
	const letter = LETTERS.findIndex((letters) => letters.includes(character.toLowerCase()));
	const key = "ABCD".includes(upper) || letter < 0 ? upper : String(letter + 2);
	const row = KEYPAD.findIndex((keys) => keys.includes(key));
	const column = KEYPAD[row]?.indexOf(key) ?? -1;
	return row < 0 ? [] : [ROW_TONES[row] ?? 0, COLUMN_TONES[column] ?? 0];
}
/** DTMF Tones, which dials a sequence: each key's two tones for the duty cycle's share of its slot, then silence before the next key. */
export const dtmfCommand = generatorCommand({
	id: "generate.dtmf-tones",
	name: "DTMF Tones",
	fields: [
		{ arg: "dtmfSequence", label: "DTMF sequence" },
		{ arg: "amplitude", label: "Amplitude (0-1)", min: 0, max: 1, step: 0.01 },
		{ arg: "dutyCycle", label: "Duty cycle (%)", min: 0, max: 100, step: 0.1, slider: true },
	],
	defaults: { dtmfSequence: "audacity", amplitude: 0.8, dutyCycle: 55 },
	process: ([silence = new Float32Array()], settings, rate) => {
		const keys = [...String(settings.dtmfSequence)].map(keyTones).filter((tones) => tones.length);
		const duty = Number(settings.dutyCycle) / 100;
		if (keys.length === 0 || duty <= 0) return [silence];
		// Every key has a slot but the last, which ends with its tone.
		const slot = silence.length / (keys.length - 1 + duty);
		const level = Number(settings.amplitude) / 2;
		return [
			silence.map((_, i) => {
				const into = i % slot;
				const tones = into < slot * duty ? keys[Math.floor(i / slot)] : [];
				return (tones ?? []).reduce(
					(sum, hz) => sum + level * Math.sin((2 * Math.PI * hz * into) / rate),
					0,
				);
			}),
		];
	},
});
