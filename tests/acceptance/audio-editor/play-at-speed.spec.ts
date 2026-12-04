import { expect, test } from "@openware/e2e";
import { sameSamples } from "@openware/e2e/audio";
import type { Locator } from "@playwright/test";
import { button, expectStatus, exportAudio, fixtureAudio, openWith } from "./support.ts";

/** A slider's value, from aria-valuenow or a native range input's value. */
async function sliderValue(slider: Locator): Promise<number> {
	return Number((await slider.getAttribute("aria-valuenow")) ?? (await slider.inputValue()));
}

/** Sets a slider: a native range input is filled, a custom one stepped with the arrow keys. */
async function setSlider(slider: Locator, value: number): Promise<void> {
	if ((await slider.evaluate((element) => element.tagName)) === "INPUT") {
		await slider.fill(String(value));
		return;
	}
	for (let step = 0; step < 500 && (await sliderValue(slider)) < value; step++) {
		await slider.press("ArrowRight");
	}
}

test("audio.play-at-speed.double", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	const toolbar = tool.getByRole("toolbar", { name: "Play-at-Speed", exact: true });
	const speed = toolbar.getByRole("slider", { name: "Playback speed", exact: true });
	await setSlider(speed, 2);
	await expect.poll(() => sliderValue(speed)).toBeCloseTo(2, 2);
	const started = Date.now();
	await button(toolbar, "Play-at-Speed").click();
	await expectStatus(tool, "Playing.");
	await expectStatus(tool, "Stopped.");
	expect(Date.now() - started, "milliseconds until Stopped.").toBeLessThan(800);
	const [audio, original] = [await exportAudio(page, tool), await fixtureAudio("tone.wav")];
	expect(
		sameSamples(
			audio.channels[0] ?? new Float32Array(),
			original.channels[0] ?? new Float32Array(),
		),
		"the export matches tone.wav",
	).toBe(true);
});
