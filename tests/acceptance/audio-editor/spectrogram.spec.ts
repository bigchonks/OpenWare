import { expect, test } from "@openware/e2e";
import {
	brightestRowFromBottom,
	button,
	chooseFromTrackMenu,
	dialog,
	openWith,
	picture,
	setControls,
	type Tool,
	track,
	waveform,
} from "./support.ts";

function spectrogram(tool: Tool, trackName: string) {
	return track(tool, trackName).getByRole("region", { name: "Spectrogram", exact: true });
}

test("audio.spectrogram.view", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await chooseFromTrackMenu(tool, "tone", ["Spectrogram"]);
	await expect(spectrogram(tool, "tone")).toBeVisible();
	await expect(waveform(tool, "tone")).toBeHidden();
	await expect(
		track(tool, "tone").getByRole("region", { name: /^Vertical scale, / }),
	).toHaveAccessibleName(/^Vertical scale, .+ to .+Hz$/);
});

test("audio.spectrogram.linear", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await chooseFromTrackMenu(tool, "tone", ["Spectrogram"]);
	await chooseFromTrackMenu(tool, "tone", ["Spectrogram Settings"]);
	const settings = dialog(tool, "Spectrogram Settings");
	await setControls(settings, {
		Scale: "Linear",
		"Min Frequency (Hz)": 0,
		"Max Frequency (Hz)": 8000,
	});
	await button(settings, "OK").click();
	await expect(settings).toBeHidden();
	await expect
		.poll(
			async () =>
				Math.abs(brightestRowFromBottom(await picture(page, spectrogram(tool, "tone"))) - 0.055),
			{ message: "distance of the brightest row from 5.5 % of the height" },
		)
		.toBeLessThanOrEqual(0.02);
});

test("audio.spectrogram.multi", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await chooseFromTrackMenu(tool, "tone", ["Multi-view"]);
	const views = [waveform(tool, "tone"), spectrogram(tool, "tone")];
	for (const view of views) await expect(view).toBeVisible();
	const [a, b] = await Promise.all(views.map((view) => view.boundingBox()));
	if (!a || !b) throw new Error("the Waveform and Spectrogram have no boxes");
	const stacked = a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1;
	const sideBySide = a.x < b.x + b.width && b.x < a.x + a.width;
	expect(stacked && sideBySide, "the Waveform and Spectrogram are one above the other").toBe(true);
});
