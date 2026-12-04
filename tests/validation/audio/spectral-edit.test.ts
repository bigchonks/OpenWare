import { type Audio, componentDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	type Editor,
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	problemAfter,
	selectAll,
} from "./support.ts";

/** chord.wav in Spectrogram view with all of it selected from `low` to `high` Hz. */
async function chordBand(low: number, high: number): Promise<Editor> {
	const tool = await openEditor("chord.wav");
	await tool.run("track.view", { track: 0, view: "spectrogram" });
	await selectAll(tool);
	await tool.run("select.frequencies", { low, high });
	return tool;
}

/** How much a frequency's component changed from chord.wav to `audio`, in dB. */
async function componentChange(audio: Audio, hz: number): Promise<number> {
	return componentDb(audio, hz) - componentDb(await fixtureAudio("chord.wav"), hz);
}

test("audio.spectral-edit.delete", async () => {
	const tool = await chordBand(50, 200);
	await tool.run("effect.spectral-delete");
	const audio = await exported(tool);
	const low = await componentChange(audio, 100);
	expect(low, "the 100 Hz component's change").toBeLessThanOrEqual(-20);
	const high = await componentChange(audio, 5000);
	expect(Math.abs(high), "the 5,000 Hz component's change").toBeLessThan(1);
});

test("audio.spectral-edit.eq", async () => {
	const tool = await chordBand(50, 200);
	await tool.run("effect.spectral-parametric-eq", { gain: -12 });
	const audio = await exported(tool);
	const low = await componentChange(audio, 100);
	expect(low, "the 100 Hz component's change").toBeLessThanOrEqual(-9);
	expect(low, "the 100 Hz component's change").toBeGreaterThanOrEqual(-15);
	const high = await componentChange(audio, 5000);
	expect(Math.abs(high), "the 5,000 Hz component's change").toBeLessThan(1);
});

test("audio.spectral-edit.none", async () => {
	const tool = await openEditor("chord.wav");
	await selectAll(tool);
	expect(tool.state().selection.low, "no frequencies are selected").toBeNull();
	const problem = await problemAfter(tool, () => tool.run("effect.spectral-parametric-eq"));
	expect(problem).toMatch(/spectral selection/i);
	expectSameAudio(await exported(tool), await fixtureAudio("chord.wav"));
});
