import { expect, test } from "vitest";
import type { AudioWaveform } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type Editor,
	emptyEditor,
	expectNear,
	importAudio,
	waveform,
	waveTrack,
} from "./support.ts";

interface Extent {
	/** The lowest and highest samples drawn in the columns. */
	low: number;
	high: number;
	/** True when every column has a clip under it. */
	drawn: boolean;
}

/** What one channel draws between two shares of the track area's width. */
function extentAt(drawn: AudioWaveform, channel: number, [from, to]: [number, number]): Extent {
	const columns = drawn.channels[channel] ?? [];
	const part = columns.slice(Math.round(from * columns.length), Math.round(to * columns.length));
	const values = part.filter((column) => column !== null);
	return {
		low: Math.min(...values.map(([low]) => low)),
		high: Math.max(...values.map(([, high]) => high)),
		drawn: part.length > 0 && values.length === part.length,
	};
}

/** The share of the track area's width at which a time lies. */
function share(tool: Editor, seconds: number): number {
	const { start, end } = tool.state().view;
	return (seconds - start) / (end - start);
}

function expectExtent(
	extent: Extent,
	[low, high]: [number, number],
	tolerance: number,
	what: string,
) {
	expect(extent.drawn, `${what} is drawn`).toBe(true);
	expectNear(extent.low, low, tolerance, `lowest sample of ${what}`);
	expectNear(extent.high, high, tolerance, `highest sample of ${what}`);
}

test("audio.waveform.tone", async () => {
	const tool = await emptyEditor();
	await importAudio(tool, "tone.wav");
	const drawn = await waveform(tool, 0);
	for (let i = 0; i < 20; i++) {
		const from = 0.01 + i * 0.049;
		const where = `the waveform from ${Math.round(from * 100)} % of its width`;
		expectExtent(extentAt(drawn, 0, [from, from + 0.049]), [-0.5, 0.5], 0.1, where);
	}
	expect(waveTrack(tool).scale).toEqual({ bottom: -1, top: 1 });
});

test("audio.waveform.shape", async () => {
	const tool = await emptyEditor();
	await importAudio(tool, "ramp.wav");
	const drawn = await waveform(tool, 0);
	let previous = Number.NEGATIVE_INFINITY;
	for (let i = 0; i < 10; i++) {
		const from = i / 10;
		const extent = extentAt(drawn, 0, [from + 0.01, from + 0.09]);
		const level = (extent.low + extent.high) / 2;
		expect(extent.drawn, `the waveform at ${i * 10} % is drawn`).toBe(true);
		expectNear(level, from + 0.05 - 0.5, 0.1, `level at ${Math.round((from + 0.05) * 100)} %`);
		expect(level, "the waveform rises from left to right").toBeGreaterThan(previous);
		previous = level;
	}
});

test("audio.waveform.gaps", async () => {
	const tool = await emptyEditor();
	await importAudio(tool, "gap.wav", "stereo.wav");
	const at = (from: number, to: number): [number, number] => [share(tool, from), share(tool, to)];
	const gap = await waveform(tool, 0);
	expectExtent(extentAt(gap, 0, at(0.05, 0.45)), [-0.5, 0.5], 0.12, "gap from 0 s");
	expectExtent(extentAt(gap, 0, at(0.6, 2.4)), [0, 0], 0.06, "gap's silence");
	expectExtent(extentAt(gap, 0, at(2.55, 2.95)), [-0.5, 0.5], 0.12, "gap from 2.5 s");
	const stereo = await waveform(tool, 1);
	expectExtent(extentAt(stereo, 0, at(0.1, 0.9)), [-0.5, 0.5], 0.12, "stereo's upper row");
	expectExtent(extentAt(stereo, 1, at(0.1, 0.9)), [0, 0], 0.06, "stereo's lower row");
});
