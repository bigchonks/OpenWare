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

test("audio.label-sounds.regions", async () => {
	const pulses = makePulses(random("audio.label-sounds.regions"));
	const tool = await openFiles(pulses.file);
	await selectAll(tool);
	await tool.run("analyze.label-sounds", {
		minimumSilenceDuration: 0.2,
		minimumLabelInterval: 0.2,
	});
	expect(trackNames(tool)).toHaveLength(2);
	const labels = labelTrack(tool, 1).labels;
	expect(labels.map((label) => label.text)).toEqual(
		pulses.starts.map((_, i) => `Sound ${String(i + 1).padStart(2, "0")}`),
	);
	pulses.starts.forEach((start, i) => {
		const label = labels[i] ?? { start: Number.NaN, end: Number.NaN };
		const name = `Sound ${String(i + 1).padStart(2, "0")}`;
		expectNear(label.start, start, 0.01, `the start of ${name}`);
		expectNear(label.end - label.start, pulses.length, 0.01, `the length of ${name}`);
	});
});
