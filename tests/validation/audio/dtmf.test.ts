import { type Audio, componentDb, lengthSeconds, spectrum } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { emptyEditor, expectNear, exported, hundredths, random, TOLERANCE } from "./support.ts";

/** The frequencies of the `count` strongest peaks in the middle half's spectrum, at least 50 Hz apart. */
function strongestComponents(audio: Audio, count: number): number[] {
	const { binHz, magnitudes } = spectrum(audio);
	const found: number[] = [];
	const taken = (bin: number) => found.some((hz) => Math.abs(bin * binHz - hz) < 50);
	while (found.length < count) {
		let best = -1;
		for (let bin = 1; bin < magnitudes.length; bin++) {
			if (taken(bin)) continue;
			if (best < 0 || (magnitudes[bin] ?? 0) > (magnitudes[best] ?? 0)) best = bin;
		}
		found.push(best * binHz);
	}
	return found;
}

/** The keypad's rows and columns: a digit's tone is its row's frequency with its column's. */
const ROWS = ["123", "456", "789", "*0#"];
const ROW_HZ = [697, 770, 852, 941];
const COLUMN_HZ = [1209, 1336, 1477];

test("audio.dtmf.digit", async () => {
	const values = random("audio.dtmf.digit");
	const digit = values.pick([..."0123456789"]);
	const row = ROWS.findIndex((keys) => keys.includes(digit));
	const [lowHz = 0, highHz = 0] = [ROW_HZ[row], COLUMN_HZ[ROWS[row]?.indexOf(digit) ?? 0]];
	const duration = hundredths(values, 0.8, 1.5);
	const tool = await emptyEditor();
	await tool.run("generate.dtmf-tones", { dtmfSequence: digit, dutyCycle: 100, duration });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), duration, TOLERANCE.length, "length");
	const [low = 0, high = 0] = strongestComponents(audio, 2).sort((a, b) => a - b);
	expectNear(low, lowHz, lowHz * TOLERANCE.frequency, "lower component (Hz)");
	expectNear(high, highHz, highHz * TOLERANCE.frequency, "higher component (Hz)");
	const gap = Math.abs(componentDb(audio, lowHz) - componentDb(audio, highHz));
	expect(gap, "level gap").toBeLessThan(3);
});
