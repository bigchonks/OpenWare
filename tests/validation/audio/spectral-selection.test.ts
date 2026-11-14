import { expect, test } from "vitest";
import type { AudioSpectrogram } from "../../../packages/tool-sdk/src/headless/index.ts";
import { type Editor, expectNear, openEditor, selectAll, TOLERANCE } from "./support.ts";

/** chord.wav in Spectrogram view with all of it selected. */
async function chordInSpectrogram(): Promise<Editor> {
	const tool = await openEditor("chord.wav");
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
	const tool = await chordInSpectrogram();
	await tool.run("track.spectrogram-settings", {
		track: 0,
		scale: "linear",
		minFrequency: 0,
		maxFrequency: 8000,
	});
	await tool.run("select.frequencies", { low: 1000, high: 4000 });
	expectBand(tool, 1000, 4000);
	const { scale } = (await tool.run("track.spectrogram", { track: 0 })) as AudioSpectrogram;
	const height = (hz: number): number => (hz - scale.bottom) / (scale.top - scale.bottom);
	expectNear(height(1000), 0.125, 0.02, "the band's lowest row");
	expectNear(height(4000), 0.5, 0.02, "the band's highest row");
});

test("audio.spectral-selection.toggle", async () => {
	const tool = await chordInSpectrogram();
	await tool.run("select.frequencies", { low: 50, high: 200 });
	await tool.run("select.spectral-toggle");
	const { low, high } = tool.state().selection;
	expect([low, high], "Low and High frequency are empty").toEqual([null, null]);
	await tool.run("select.spectral-toggle");
	expectBand(tool, 50, 200);
});

test("audio.spectral-selection.peak", async () => {
	const tool = await chordInSpectrogram();
	await tool.run("select.frequencies", { low: 50, high: 200 });
	await tool.run("view.spectral-selection-mode", { mode: "center-width" });
	expect(tool.state().view.spectralSelectionMode).toBe("center-width");
	await tool.run("select.next-higher-peak");
	const { low, high } = tool.state().selection;
	// Center frequency is the geometric middle of the band.
	const center = Math.sqrt((low ?? Number.NaN) * (high ?? Number.NaN));
	expectNear(center, 5000, 5000 * TOLERANCE.aboutFrequency, "Center frequency");
});
