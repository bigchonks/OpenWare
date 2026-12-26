import { expect, test } from "vitest";
import type { AudioSpectrogram } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type Editor,
	expectNear,
	makeTone,
	openEditor,
	openFiles,
	random,
	waveform,
	waveTrack,
} from "./support.ts";

/** What the spectrogram of the track at `index` draws. */
async function spectrogram(tool: Editor, index = 0): Promise<AudioSpectrogram> {
	return (await tool.run("track.spectrogram", { track: index })) as AudioSpectrogram;
}

/** Where the brightest row lies, as a share of the picture's height from the bottom. */
function brightestRow(rows: readonly number[]): number {
	return (rows.indexOf(Math.max(...rows)) + 0.5) / rows.length;
}

function expectScale(drawn: AudioSpectrogram, bottom: number, top: number): void {
	expectNear(drawn.scale.bottom, bottom, 1, "Hz at the bottom of the vertical scale");
	expectNear(drawn.scale.top, top, 1, "Hz at the top of the vertical scale");
}

test("audio.spectrogram.view", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("track.view", { track: 0, view: "spectrogram" });
	expect(waveTrack(tool).view, "the spectrogram replaces the waveform").toBe("spectrogram");
	const drawn = await spectrogram(tool);
	expectScale(drawn, 0, 20000);
	expect(drawn.channels).toHaveLength(1);
	expect(drawn.channels[0]?.length ?? 0, "rows drawn").toBeGreaterThan(0);

	const two = await openEditor("tone.wav", "gap.wav");
	await two.run("track.view", { track: 1, view: "spectrogram" });
	const views = [waveTrack(two, 0).view, waveTrack(two, 1).view];
	expect(views, "only the track named changes").toEqual(["waveform", "spectrogram"]);
});

test("audio.spectrogram.linear", async () => {
	const values = random("audio.spectrogram.linear");
	const tone = makeTone(values);
	const tool = await openFiles(tone.file);
	await tool.run("track.view", { track: 0, view: "spectrogram" });
	await tool.run("track.spectrogram-settings", {
		track: 0,
		scale: "linear",
		minFrequency: 0,
		maxFrequency: 8000,
	});
	expect(waveTrack(tool).spectrogram).toMatchObject({
		scale: "linear",
		minFrequency: 0,
		maxFrequency: 8000,
	});
	const drawn = await spectrogram(tool);
	expectScale(drawn, 0, 8000);
	const row = brightestRow(drawn.channels[0] ?? []);
	expectNear(row, tone.frequency / 8000, 0.02, "the brightest row's height from the bottom");

	// A clip shorter than the window, which reads the time beside the clip as silence.
	const short = makeTone(values, { seconds: 0.03, frequency: values.int(2000, 5000) });
	const brief = await openFiles(short.file);
	await brief.run("track.view", { track: 0, view: "spectrogram" });
	await brief.run("track.spectrogram-settings", { track: 0, scale: "linear", maxFrequency: 8000 });
	const bright = brightestRow((await spectrogram(brief)).channels[0] ?? []);
	expectNear(bright, short.frequency / 8000, 0.02, "the brightest row of a short clip");
});

test("audio.spectrogram.multi", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("track.multi-view", { track: 0, on: true });
	expect(waveTrack(tool).view, "Multi-view shows both").toBe("multi");
	const columns = (await waveform(tool, 0)).channels[0] ?? [];
	expect(
		columns.some((column) => column !== null),
		"the waveform is drawn",
	).toBe(true);
	expect((await spectrogram(tool)).channels[0]?.length ?? 0, "spectrogram rows").toBeGreaterThan(0);
});
