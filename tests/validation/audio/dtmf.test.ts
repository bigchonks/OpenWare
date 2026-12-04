import { type Audio, componentDb, lengthSeconds, spectrum } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { emptyEditor, expectNear, exported, TOLERANCE } from "./support.ts";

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

test("audio.dtmf.digit", async () => {
	const tool = await emptyEditor();
	await tool.run("generate.dtmf-tones", { dtmfSequence: "1", dutyCycle: 100, duration: 1 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	const [low = 0, high = 0] = strongestComponents(audio, 2).sort((a, b) => a - b);
	expectNear(low, 697, 697 * TOLERANCE.frequency, "lower component (Hz)");
	expectNear(high, 1209, 1209 * TOLERANCE.frequency, "higher component (Hz)");
	expect(Math.abs(componentDb(audio, 697) - componentDb(audio, 1209)), "level gap").toBeLessThan(3);
});
