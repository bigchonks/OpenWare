import { expect, test } from "vitest";
import type { AudioAnalysis } from "../../../packages/tool-sdk/src/headless/index.ts";
import { labelTrack, openEditor, selectAll, trackNames } from "./support.ts";

test("audio.find-clipping.runs", async () => {
	const tool = await openEditor("clipped.wav");
	await selectAll(tool);
	await tool.run("analyze.find-clipping");
	expect(trackNames(tool)).toEqual(["clipped", "Clipping"]);
	const labels = labelTrack(tool, 1).labels;
	expect(labels).toHaveLength(880);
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
