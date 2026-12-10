import { expect, test } from "vitest";
import { mixDown } from "./mix-down.ts";

const track = (channels: number[][], clips = [{ start: 0, end: channels[0]?.length ?? 0 }]) => ({
	sampleRate: 1,
	channels: channels.map((samples) => Float32Array.from(samples)),
	clips,
});

test("sums mono tracks without limiting", () => {
	const mix = mixDown([track([[0.6, 0.2]]), track([[0.6, -0.2]])], {
		start: 0,
		end: 2,
		rate: 1,
		channels: 1,
	});
	expect(Array.from(mix[0] ?? [])).toEqual([Math.fround(1.2), 0]);
});

test("averages a stereo track into a mono mix and copies a mono track to both stereo channels", () => {
	const stereo = track([
		[0.5, 0.5],
		[0, 0.25],
	]);
	expect(
		Array.from(mixDown([stereo], { start: 0, end: 2, rate: 1, channels: 1 })[0] ?? []),
	).toEqual([0.25, 0.375]);
	const both = mixDown([track([[0.5, -0.5]])], { start: 0, end: 2, rate: 1, channels: 2 });
	expect(both.map((channel) => Array.from(channel))).toEqual([
		[0.5, -0.5],
		[0.5, -0.5],
	]);
});

test("mixes only the audio of clips inside the span, placed at their time", () => {
	const gapped = track(
		[[1, 2, 3, 4, 5]],
		[
			{ start: 0, end: 1 },
			{ start: 3, end: 5 },
		],
	);
	expect(
		Array.from(mixDown([gapped], { start: 0, end: 5, rate: 1, channels: 1 })[0] ?? []),
	).toEqual([1, 0, 0, 4, 5]);
	expect(
		Array.from(mixDown([gapped], { start: 2, end: 4, rate: 1, channels: 1 })[0] ?? []),
	).toEqual([0, 4]);
});
