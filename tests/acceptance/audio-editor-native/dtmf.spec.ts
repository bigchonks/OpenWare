import { type Audio, componentDb, lengthSeconds, spectrum } from "@openware/e2e/audio";
import {
	button,
	choose,
	dialog,
	expect,
	expectNear,
	exportAudio,
	setControls,
	TOLERANCE,
	test,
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

test("audio.dtmf.digit", async ({ app }) => {
	await choose(app, "Generate", "DTMF Tones");
	const window = dialog(app, "DTMF Tones");
	await window.waitFor("visible");
	await setControls(window, { "DTMF sequence": "1", Duration: "00:00:01.000" });
	const dutyCycle = window.getByRole("slider", { name: "Duty cycle (%)" });
	await dutyCycle.press("End");
	await expect.poll(() => dutyCycle.value()).toBe(100);
	await button(window, "Generate").click();
	await window.waitFor("detached");
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length (s)");
	const [low = 0, high = 0] = strongestComponents(audio, 2).sort((a, b) => a - b);
	expectNear(low, 697, 697 * TOLERANCE.frequency, "lower component (Hz)");
	expectNear(high, 1209, 1209 * TOLERANCE.frequency, "higher component (Hz)");
	expect(Math.abs(componentDb(audio, 697) - componentDb(audio, 1209))).toBeLessThan(3);
});
