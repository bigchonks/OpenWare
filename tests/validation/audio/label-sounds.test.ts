import { expect, test } from "vitest";
import { expectNear, labelTrack, openEditor, selectAll, trackNames } from "./support.ts";

test("audio.label-sounds.regions", async () => {
	const tool = await openEditor("pulses.wav");
	await selectAll(tool);
	await tool.run("analyze.label-sounds", {
		minimumSilenceDuration: 0.2,
		minimumLabelInterval: 0.2,
	});
	expect(trackNames(tool)).toHaveLength(2);
	const labels = labelTrack(tool, 1).labels;
	expect(labels.map((label) => label.text)).toEqual([
		"Sound 01",
		"Sound 02",
		"Sound 03",
		"Sound 04",
	]);
	[0.5, 1, 1.5, 2].forEach((start, i) => {
		const label = labels[i] ?? { start: Number.NaN, end: Number.NaN };
		expectNear(label.start, start, 0.01, `the start of Sound 0${i + 1}`);
		expectNear(label.end - label.start, 0.1, 0.01, `the length of Sound 0${i + 1}`);
	});
});
