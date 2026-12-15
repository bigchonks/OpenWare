import { expect, test } from "vitest";
import {
	db,
	type Editor,
	expectNear,
	makeTone,
	openEditor,
	openFiles,
	random,
	waveform,
	waveTrack,
} from "./support.ts";

/** Expects the vertical scale to read `bottom` to `top`, to the digit it shows. */
function expectScale(tool: Editor, bottom: number, top: number, tolerance = 0.05): void {
	const { scale } = waveTrack(tool);
	expectNear(scale.bottom, bottom, tolerance, "the vertical scale's bottom");
	expectNear(scale.top, top, tolerance, "the vertical scale's top");
}

/** The median of each column's peak sample in the middle eight tenths of the first channel. */
async function typicalPeak(tool: Editor, index: number): Promise<number> {
	const columns = (await waveform(tool, index)).channels[0] ?? [];
	const peaks = columns
		.slice(Math.floor(columns.length * 0.1), Math.ceil(columns.length * 0.9))
		.flatMap((column) => (column === null ? [] : [Math.max(-column[0], column[1])]))
		.sort((a, b) => a - b);
	return peaks[Math.floor(peaks.length / 2)] ?? 0;
}

test("audio.waveform-views.zoom", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("track.scale-zoom-in", { track: 0 });
	expectScale(tool, -0.5, 0.5);
	await tool.run("track.scale-reset", { track: 0 });
	expectScale(tool, -1, 1);
});

test("audio.waveform-views.db", async () => {
	const tone = makeTone(random("audio.waveform-views.db"));
	const tool = await openFiles(tone.file);
	await tool.run("track.scale-type", { track: 0, type: "logarithmic-db" });
	expect(waveTrack(tool).scaleType).toBe("logarithmic-db");
	expectScale(tool, -60, 0, 0.5);
	const { bottom, top } = waveTrack(tool).scale;
	const reach = (20 * Math.log10(await typicalPeak(tool, 0)) - bottom) / (top - bottom);
	// About: 1 dB of the 60 dB scale, on which the tone's peak lies its level above -60 dB.
	const expected = (db(tone.amplitude) + 60) / 60;
	expectNear(reach, expected, 1 / 60, "the waveform's reach from the centre to the edges");
});

test("audio.waveform-views.half-wave", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("track.scale-half-wave", { track: 0 });
	expectScale(tool, 0, 1);
});

test("audio.waveform-views.clipping", async () => {
	const tool = await openEditor("clipped.wav", "tone.wav");
	const marked = async (index: number) => (await waveform(tool, index)).clipped[0] ?? [];
	expect((await marked(0)).some(Boolean), "clipped marks before the option is on").toBe(false);
	await tool.run("view.show-clipping", { on: true });
	expect(tool.state().view.showClipping).toBe(true);
	expect((await marked(0)).some(Boolean), "clipped's waveform marks clipped samples").toBe(true);
	const tone = await marked(1);
	expect(tone.length, "tone's columns").toBeGreaterThan(0);
	expect(tone.some(Boolean), "tone's waveform marks clipped samples").toBe(false);
});
