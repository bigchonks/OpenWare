import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	applyEffect,
	button,
	choose,
	dialog,
	expect,
	expectNear,
	exportAudio,
	importEach,
	selectAll,
	setControl,
	TOLERANCE,
	test,
} from "./support.ts";

/** The value of a spinbutton in `scope`. */
async function numberIn(scope: NativeLocator, name: string): Promise<number> {
	return scope.getByRole("spinbutton", { name }).value();
}

test("audio.change-pitch.octave", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, ["Effect", "Pitch and Tempo", "Change Pitch"], {
		"Semitones (half-steps)": 12,
	});
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 880, 880 * TOLERANCE.frequency, "middle-half frequency");
});

test("audio.change-pitch.detect", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await choose(app, "Effect", "Pitch and Tempo", "Change Pitch");
	const window = dialog(app, "Change Pitch");
	await window.waitFor("visible");
	const pitchFrom = window.getByRole("combobox", { name: "Pitch from" });
	await expect.poll(() => pitchFrom.text()).toBe("A");
	await expect
		.poll(async () => Math.abs((await numberIn(window, "Frequency (Hz) from")) - 440))
		.toBeLessThanOrEqual(440 * TOLERANCE.aboutFrequency);
	await setControl(window, "Frequency (Hz) to", 660);
	await button(window, "Apply").click();
	await window.waitFor("detached");
	const frequency = zeroCrossingFrequency(await exportAudio(app), "middle half");
	expectNear(frequency, 660, 660 * TOLERANCE.frequency, "middle-half frequency");
});
