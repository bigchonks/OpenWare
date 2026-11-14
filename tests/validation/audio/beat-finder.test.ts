import { expect, test } from "vitest";
import { expectNear, labelTrack, openEditor, selectAll, trackNames } from "./support.ts";

test("audio.beat-finder.pulses", async () => {
	const tool = await openEditor("pulses.wav");
	await selectAll(tool);
	await tool.run("analyze.beat-finder");
	expect(trackNames(tool)).toHaveLength(2);
	const labels = labelTrack(tool, 1).labels;
	expect(labels.map((label) => label.text)).toEqual(["B", "B", "B", "B"]);
	[0.5, 1, 1.5, 2].forEach((time, i) => {
		expectNear(labels[i]?.start ?? Number.NaN, time, 0.02, `label ${i + 1}`);
	});
});
