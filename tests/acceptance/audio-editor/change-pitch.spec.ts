import { expect, test } from "@openware/e2e";
import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import type { Locator } from "@playwright/test";
import {
	applyEffect,
	button,
	choose,
	dialog,
	expectNear,
	exportAudio,
	openWith,
	selectAll,
	setControl,
	TOLERANCE,
} from "./support.ts";

/** The option a combobox shows, native select or custom. */
async function shownOption(combobox: Locator): Promise<string> {
	return combobox.evaluate((element) => {
		if (element.tagName === "SELECT") {
			return (element as HTMLSelectElement).selectedOptions[0]?.label ?? "";
		}
		if (element.tagName === "INPUT") return (element as HTMLInputElement).value;
		return element.textContent?.trim() ?? "";
	});
}

async function numberIn(scope: Locator, name: string): Promise<number> {
	return Number(await scope.getByRole("spinbutton", { name, exact: true }).inputValue());
}

test("audio.change-pitch.octave", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Pitch and Tempo", "Change Pitch"], {
		"Semitones (half-steps)": 12,
	});
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 880, 880 * TOLERANCE.frequency, "middle-half frequency");
});

test("audio.change-pitch.detect", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await choose(tool, "Effect", "Pitch and Tempo", "Change Pitch");
	const window = dialog(tool, "Change Pitch");
	const pitchFrom = window.getByRole("combobox", { name: "Pitch from", exact: true });
	await expect.poll(() => shownOption(pitchFrom)).toBe("A");
	await expect
		.poll(async () => Math.abs((await numberIn(window, "Frequency (Hz) from")) - 440))
		.toBeLessThanOrEqual(440 * TOLERANCE.aboutFrequency);
	await setControl(window, "Frequency (Hz) to", 660);
	await button(window, "Apply").click();
	await expect(window).toBeHidden();
	const frequency = zeroCrossingFrequency(await exportAudio(page, tool), "middle half");
	expectNear(frequency, 660, 660 * TOLERANCE.frequency, "middle-half frequency");
});
