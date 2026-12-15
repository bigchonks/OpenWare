import { peakDb, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	clipSpans,
	db,
	expectNear,
	exported,
	hundredths,
	makeTone,
	openFiles,
	RATE,
	random,
	select,
	setCursor,
	sine,
	spanName,
	TOLERANCE,
	type Tone,
	wavFile,
} from "./support.ts";

test("audio.crossfades.clips", async () => {
	const values = random("audio.crossfades.clips");
	const tone = makeTone(values);
	const at = hundredths(values, 0.4, tone.seconds - 0.4);
	const tool = await openFiles(tone.file);
	await setCursor(tool, at);
	await tool.run("clip.split");
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, at), spanName("tone", at, tone.seconds)]);
	await select(tool, at - 0.1, at + 0.1);
	await tool.run("effect.crossfade-clips");
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds)]);
	const audio = await exported(tool);
	const level = db(tone.amplitude);
	const [before, after] = [
		{ start: 0, end: at - 0.2 },
		{ start: at + 0.2, end: tone.seconds },
	];
	expectNear(peakDb(audio, before), level, TOLERANCE.level, "peak before the crossfade");
	expectNear(peakDb(audio, after), level, TOLERANCE.level, "peak after the crossfade");
});

/**
 * A tone like tone.wav, drawn from `values`, whose cycles are each a whole number of samples and
 * whose tenths each hold whole cycles, as tone.wav's do: its first and last tenths are the same
 * samples, so Automatic fades one of two copies out and the other in.
 */
function evenTone(values: Random): Tone {
	const period = values.pick([90, 98, 100, 105]);
	const cycles = values.int(Math.ceil((0.09 * RATE) / period), Math.floor((0.15 * RATE) / period));
	const amplitude = values.int(300, 600) / 1000;
	const cycle = sine(RATE / period, period / RATE, amplitude);
	const samples = new Float64Array(10 * cycles * period);
	for (let at = 0; at < samples.length; at += period) samples.set(cycle, at);
	const seconds = samples.length / RATE;
	return { file: wavFile("tone.wav", samples), frequency: RATE / period, amplitude, seconds };
}

test("audio.crossfades.tracks", async () => {
	const tone = evenTone(random("audio.crossfades.tracks"));
	const tool = await openFiles(tone.file, tone.file);
	await select(tool, 0, tone.seconds, [0, 1]);
	await tool.run("effect.crossfade-tracks", { fadeType: "constant-gain" });
	const both = await exported(tool);
	const level = db(tone.amplitude);
	for (let tenth = 0; tenth < 10; tenth++) {
		const span = { start: (tenth * tone.seconds) / 10, end: ((tenth + 1) * tone.seconds) / 10 };
		const what = `peak of ${span.start.toFixed(3)} to ${span.end.toFixed(3)} s`;
		expectNear(peakDb(both, span), level, TOLERANCE.level, what);
	}
	await tool.run("track.mute", { track: 1, on: true });
	const first = await exported(tool);
	expect(rmsDb(first, "first 10 %") - rmsDb(first, "last 10 %"), "fall").toBeGreaterThanOrEqual(15);
});
