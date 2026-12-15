import { expect, test } from "vitest";
import type { AudioAnalysis } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	labelTrack,
	makeClipped,
	openEditor,
	openFiles,
	random,
	selectAll,
	trackNames,
} from "./support.ts";

test("audio.find-clipping.runs", async () => {
	const clipped = makeClipped(random("audio.find-clipping.runs"));
	const tool = await openFiles(clipped.file);
	await selectAll(tool);
	await tool.run("analyze.find-clipping");
	expect(trackNames(tool)).toEqual(["clipped", "Clipping"]);
	// Every half cycle of the tone is clipped at its peak.
	const labels = labelTrack(tool, 1).labels;
	expect(labels).toHaveLength(2 * clipped.cycles);
	expect(
		labels.every((label) => label.text === "Clipped"),
		"every label is Clipped",
	).toBe(true);
	expect(labels[0]?.start, "the first label's start").toBeLessThanOrEqual(0.002);
});

test("audio.find-clipping.none", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	const result = (await tool.run("analyze.find-clipping")) as AudioAnalysis;
	expect(result.message).toMatch(/no clipping/i);
	expect(trackNames(tool)).toEqual(["tone"]);
});
