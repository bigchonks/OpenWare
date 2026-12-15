import { expect, test } from "vitest";
import type {
	AudioSpectrogram,
	HeadlessFile,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type Editor,
	expectNear,
	hundredths,
	makeChord,
	openFiles,
	random,
	selectAll,
	sine,
	TOLERANCE,
	wavFile,
} from "./support.ts";

/** `file`, a chord, in Spectrogram view with all of it selected. */
async function inSpectrogram(file: HeadlessFile): Promise<Editor> {
	const tool = await openFiles(file);
	await tool.run("track.view", { track: 0, view: "spectrogram" });
	await selectAll(tool);
	return tool;
}

/** Expects Low frequency and High frequency to read `low` and `high` Hz. */
function expectBand(tool: Editor, low: number, high: number): void {
	const selection = tool.state().selection;
	expectNear(selection.low ?? Number.NaN, low, 0.5, "Low frequency");
	expectNear(selection.high ?? Number.NaN, high, 0.5, "High frequency");
}

test("audio.spectral-selection.typed", async () => {
	const values = random("audio.spectral-selection.typed");
	const tool = await inSpectrogram(makeChord(values).file);
	await tool.run("track.spectrogram-settings", {
		track: 0,
		scale: "linear",
		minFrequency: 0,
		maxFrequency: 8000,
	});
	const low = 100 * values.int(5, 20);
	const high = 100 * values.int(low / 100 + 10, 70);
	await tool.run("select.frequencies", { low, high });
	expectBand(tool, low, high);
	const { scale } = (await tool.run("track.spectrogram", { track: 0 })) as AudioSpectrogram;
	const height = (hz: number): number => (hz - scale.bottom) / (scale.top - scale.bottom);
	expectNear(height(low), low / 8000, 0.02, "the band's lowest row");
	expectNear(height(high), high / 8000, 0.02, "the band's highest row");
});

test("audio.spectral-selection.toggle", async () => {
	const values = random("audio.spectral-selection.toggle");
	const tool = await inSpectrogram(makeChord(values).file);
	const [low, high] = [values.int(40, 90), values.int(150, 400)];
	await tool.run("select.frequencies", { low, high });
	await tool.run("select.spectral-toggle");
	const selection = tool.state().selection;
	expect([selection.low, selection.high], "Low and High frequency are empty").toEqual([null, null]);
	await tool.run("select.spectral-toggle");
	expectBand(tool, low, high);
});

test("audio.spectral-selection.peak", async () => {
	const values = random("audio.spectral-selection.peak");
	// chord.wav as it is made, with its upper note drawn: the peak the selection moves up to.
	const [peak, seconds] = [values.int(3000, 6000), hundredths(values, 0.9, 1.5)];
	const upper = sine(peak, seconds, 0.25);
	const samples = sine(100, seconds, 0.25).map((sample, n) => sample + (upper[n] ?? 0));
	const tool = await inSpectrogram(wavFile("chord.wav", samples));
	await tool.run("select.frequencies", { low: 50, high: 200 });
	await tool.run("view.spectral-selection-mode", { mode: "center-width" });
	expect(tool.state().view.spectralSelectionMode).toBe("center-width");
	await tool.run("select.next-higher-peak");
	const { low, high } = tool.state().selection;
	// Center frequency is the geometric middle of the band.
	const center = Math.sqrt((low ?? Number.NaN) * (high ?? Number.NaN));
	expectNear(center, peak, peak * TOLERANCE.aboutFrequency, "Center frequency");
});
