import { type Audio, componentDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	decoded,
	type Editor,
	expectSameAudio,
	exported,
	makeChord,
	openFiles,
	problemAfter,
	random,
	selectAll,
} from "./support.ts";

/** A chord drawn for `id` in Spectrogram view with all of it selected from `low` to `high` Hz. */
async function chordBand(
	id: string,
	low: number,
	high: number,
): Promise<{ tool: Editor; file: HeadlessFile }> {
	const { file } = makeChord(random(id));
	const tool = await openFiles(file);
	await tool.run("track.view", { track: 0, view: "spectrogram" });
	await selectAll(tool);
	await tool.run("select.frequencies", { low, high });
	return { tool, file };
}

/** How much a frequency's component changed from `file` to `audio`, in dB. */
async function componentChange(audio: Audio, file: HeadlessFile, hz: number): Promise<number> {
	return componentDb(audio, hz) - componentDb(await decoded(file), hz);
}

test("audio.spectral-edit.delete", async () => {
	const { tool, file } = await chordBand("audio.spectral-edit.delete", 50, 200);
	await tool.run("effect.spectral-delete");
	const audio = await exported(tool);
	const low = await componentChange(audio, file, 100);
	expect(low, "the 100 Hz component's change").toBeLessThanOrEqual(-20);
	const high = await componentChange(audio, file, 5000);
	expect(Math.abs(high), "the 5,000 Hz component's change").toBeLessThan(1);
});

test("audio.spectral-edit.eq", async () => {
	const { tool, file } = await chordBand("audio.spectral-edit.eq", 50, 200);
	await tool.run("effect.spectral-parametric-eq", { gain: -12 });
	const audio = await exported(tool);
	const low = await componentChange(audio, file, 100);
	expect(low, "the 100 Hz component's change").toBeLessThanOrEqual(-9);
	expect(low, "the 100 Hz component's change").toBeGreaterThanOrEqual(-15);
	const high = await componentChange(audio, file, 5000);
	expect(Math.abs(high), "the 5,000 Hz component's change").toBeLessThan(1);
});

test("audio.spectral-edit.none", async () => {
	const { file } = makeChord(random("audio.spectral-edit.none"));
	const tool = await openFiles(file);
	await selectAll(tool);
	expect(tool.state().selection.low, "no frequencies are selected").toBeNull();
	const problem = await problemAfter(tool, () => tool.run("effect.spectral-parametric-eq"));
	expect(problem).toMatch(/spectral selection/i);
	expectSameAudio(await exported(tool), await decoded(file));
});
