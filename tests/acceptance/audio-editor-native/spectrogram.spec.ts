import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	brightestRowFromBottom,
	button,
	chooseFromTrackMenu,
	dialog,
	expect,
	importEach,
	picture,
	setControls,
	test,
	track,
	waveform,
} from "./support.ts";

function spectrogram(app: App, trackName: string): NativeLocator {
	return track(app, trackName).getByRole("region", { name: "Spectrogram" });
}

function verticalScale(app: App, trackName: string): NativeLocator {
	return track(app, trackName).getByRole("region", { name: /^Vertical scale, / });
}

test("audio.spectrogram.view", async ({ app }) => {
	await importEach(app, "tone.wav");
	await chooseFromTrackMenu(app, "tone", ["Spectrogram"]);
	await expect.poll(() => spectrogram(app, "tone").isVisible()).toBe(true);
	await expect.poll(() => waveform(app, "tone").isVisible()).toBe(false);
	await expect
		.poll(() => verticalScale(app, "tone").name())
		.toMatch(/^Vertical scale, .+ to .+Hz$/);
});

test("audio.spectrogram.linear", async ({ app }) => {
	await importEach(app, "tone.wav");
	await chooseFromTrackMenu(app, "tone", ["Spectrogram"]);
	await chooseFromTrackMenu(app, "tone", ["Spectrogram Settings"]);
	const settings = dialog(app, "Spectrogram Settings");
	await settings.waitFor("visible");
	await setControls(settings, {
		Scale: "Linear",
		"Min Frequency (Hz)": 0,
		"Max Frequency (Hz)": 8000,
	});
	await button(settings, "OK").click();
	await settings.waitFor("detached");
	await expect
		.poll(
			async () => Math.abs(brightestRowFromBottom(await picture(spectrogram(app, "tone"))) - 0.055),
			{ message: "distance of the brightest row from 5.5 % of the height" },
		)
		.toBeLessThanOrEqual(0.02);
});

test("audio.spectrogram.multi", async ({ app }) => {
	await importEach(app, "tone.wav");
	await chooseFromTrackMenu(app, "tone", ["Multi-view"]);
	const views = [waveform(app, "tone"), spectrogram(app, "tone")];
	for (const view of views) await expect.poll(() => view.isVisible()).toBe(true);
	const [a, b] = await Promise.all(views.map((view) => view.boundingBox()));
	if (!a || !b) throw new Error("the Waveform and Spectrogram have no boxes");
	const stacked = a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1;
	const sideBySide = a.x < b.x + b.width && b.x < a.x + a.width;
	expect(stacked && sideBySide, "the Waveform and Spectrogram are one above the other").toBe(true);
});
