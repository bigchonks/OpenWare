import { sameSamples } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	button,
	expect,
	exportAudio,
	fixtureAudio,
	importEach,
	input,
	statusText,
	test,
} from "./support.ts";

const QUICK = { intervals: [50], timeout: 10_000 };

/** Sets a slider by stepping it with the arrow keys until it reads `value`, to two decimals. */
async function setSlider(slider: NativeLocator, value: number): Promise<void> {
	await slider.focus();
	for (let step = 0; step < 500 && (await slider.value()) < value - 0.005; step++) {
		await input.press("ArrowRight");
	}
	for (let step = 0; step < 500 && (await slider.value()) > value + 0.005; step++) {
		await input.press("ArrowLeft");
	}
}

test("audio.play-at-speed.double", async ({ app }) => {
	await importEach(app, "tone.wav");
	const toolbar = app.getByRole("toolbar", { name: "Play-at-Speed" });
	const speed = toolbar.getByRole("slider", { name: "Playback speed" });
	await setSlider(speed, 2);
	await expect.poll(() => speed.value()).toBeCloseTo(2, 2);
	const play = button(toolbar, "Play-at-Speed");
	const box = await play.boundingBox();
	const started = Date.now();
	await input.click({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
	await expect.poll(() => statusText(app), QUICK).toContain("Playing.");
	await expect.poll(() => statusText(app), QUICK).toContain("Stopped.");
	expect(Date.now() - started, "milliseconds until Stopped.").toBeLessThan(800);
	const [audio, original] = [await exportAudio(app), await fixtureAudio("tone.wav")];
	expect(
		sameSamples(
			audio.channels[0] ?? new Float32Array(),
			original.channels[0] ?? new Float32Array(),
		),
		"the export matches tone.wav",
	).toBe(true);
});
