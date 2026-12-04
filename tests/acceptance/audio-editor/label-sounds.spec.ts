import { expect, test } from "@openware/e2e";
import { applyEffect, expectNear, openWith, selectAll, spans, trackNames } from "./support.ts";

test("audio.label-sounds.regions", async ({ page }) => {
	const tool = await openWith(page, "pulses.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Analyze", "Label Sounds"], {
		"Minimum silence duration (seconds)": 0.2,
		"Minimum label interval (seconds)": 0.2,
	});
	await expect.poll(async () => (await trackNames(tool)).length).toBe(2);
	const labelTrack = (await trackNames(tool)).find((name) => name !== "pulses") ?? "";
	await expect
		.poll(async () => (await spans(tool, labelTrack)).map(({ name }) => name))
		.toEqual(["Sound 01", "Sound 02", "Sound 03", "Sound 04"]);
	const labels = await spans(tool, labelTrack);
	[0.5, 1.0, 1.5, 2.0].forEach((start, i) => {
		const label = labels[i] ?? { start: Number.NaN, end: Number.NaN };
		expectNear(label.start, start, 0.01, `the start of Sound 0${i + 1}`);
		expectNear(label.end - label.start, 0.1, 0.01, `the length of Sound 0${i + 1}`);
	});
});
