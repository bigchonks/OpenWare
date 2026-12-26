import { type Audio, componentDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	db,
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

	// A band over both components, well inside its edges, lowers both.
	const wide = await chordBand("audio.spectral-edit.eq", 30, 16000);
	await wide.tool.run("effect.spectral-parametric-eq", { gain: -12 });
	const lowered = await exported(wide.tool);
	for (const hz of [100, 5000]) {
		const change = await componentChange(lowered, wide.file, hz);
		expect(change, `the ${hz} Hz component's change in a wide band`).toBeLessThanOrEqual(-3);
	}

	// Shelves on a track at 16,000 Hz, which has nothing above the band: only what is below it falls.
	const chord = makeChord(random("audio.spectral-edit.eq"));
	const slow = await openFiles(chord.file);
	await slow.run("track.rate", { track: 0, rate: 16000 });
	await selectAll(slow);
	await slow.run("select.frequencies", { low: 400, high: 12000 });
	await slow.run("effect.spectral-shelves", { gain: -12 });
	const shelved = await exported(slow);
	const [below, within] = [(100 * 16000) / 44100, (5000 * 16000) / 44100];
	const fall = componentDb(shelved, below) - db(chord.low);
	expect(fall, "the change below the band").toBeLessThanOrEqual(-9);
	const kept = componentDb(shelved, within) - db(chord.high);
	expect(Math.abs(kept), "the change in the band").toBeLessThan(3);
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
