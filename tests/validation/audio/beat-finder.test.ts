import { expect, test } from "vitest";
import {
	expectNear,
	labelTrack,
	makePulses,
	openFiles,
	random,
	selectAll,
	trackNames,
} from "./support.ts";

test("audio.beat-finder.pulses", async () => {
	const pulses = makePulses(random("audio.beat-finder.pulses"));
	const tool = await openFiles(pulses.file);
	await selectAll(tool);
	await tool.run("analyze.beat-finder");
	expect(trackNames(tool)).toHaveLength(2);
	const labels = labelTrack(tool, 1).labels;
	expect(labels.map((label) => label.text)).toEqual(pulses.starts.map(() => "B"));
	pulses.starts.forEach((time, i) => {
		expectNear(labels[i]?.start ?? Number.NaN, time, 0.02, `label ${i + 1}`);
	});
});
