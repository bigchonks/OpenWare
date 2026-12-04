import { expect, test } from "@openware/e2e";
import { type Audio, componentDb, lengthSeconds, spectrum } from "@openware/e2e/audio";
import {
	button,
	choose,
	dialog,
	expectNear,
	exportAudio,
	openEditor,
	setControls,
	TOLERANCE,
} from "./support.ts";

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

test("audio.dtmf.digit", async ({ page }) => {
	const tool = await openEditor(page);
	await choose(tool, "Generate", "DTMF Tones");
	const window = dialog(tool, "DTMF Tones");
	await expect(window).toBeVisible();
	await setControls(window, { "DTMF sequence": "1", Duration: "00:00:01.000" });
	await window.getByRole("slider", { name: "Duty cycle (%)", exact: true }).press("End");
	await button(window, "Generate").click();
	await expect(window).toBeHidden();
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length (s)");
	const [low = 0, high = 0] = strongestComponents(audio, 2).sort((a, b) => a - b);
	expectNear(low, 697, 697 * TOLERANCE.frequency, "lower component (Hz)");
	expectNear(high, 1209, 1209 * TOLERANCE.frequency, "higher component (Hz)");
	expect(Math.abs(componentDb(audio, 697) - componentDb(audio, 1209))).toBeLessThan(3);
});
