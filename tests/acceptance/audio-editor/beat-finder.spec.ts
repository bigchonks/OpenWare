import { expect, test } from "@openware/e2e";
import { applyEffect, expectNear, openWith, selectAll, spans, trackNames } from "./support.ts";

test("audio.beat-finder.pulses", async ({ page }) => {
	const tool = await openWith(page, "pulses.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Analyze", "Beat Finder"]);
	await expect
		.poll(async () => (await trackNames(tool)).filter((name) => name !== "pulses"))
		.toHaveLength(1);
	const [labelTrack = ""] = (await trackNames(tool)).filter((name) => name !== "pulses");
	await expect.poll(async () => (await spans(tool, labelTrack)).length).toBe(4);
	const labels = await spans(tool, labelTrack);
	expect(labels.map((label) => label.name)).toEqual(["B", "B", "B", "B"]);
	[0.5, 1, 1.5, 2].forEach((time, index) => {
		expectNear(labels[index]?.start ?? Number.NaN, time, 0.02, `label ${index + 1} (s)`);
	});
});
