import { expect, test } from "vitest";
import { joinClips } from "./join-clips.ts";

const track = {
	sampleRate: 4,
	channels: [new Float32Array([1, 2, 3, 4, 5, 6, 7, 8])],
	clips: [
		{ name: "a", start: 0, end: 0.5 },
		{ name: "b", start: 1, end: 1.5 },
		{ name: "c", start: 1.75, end: 2 },
	],
};

test("joins the clips a span touches, silencing the gaps between them", () => {
	const { channels, clips } = joinClips(track, 0.25, 1.25);
	expect(Array.from(channels[0] ?? [])).toEqual([1, 2, 0, 0, 5, 6, 7, 8]);
	expect(clips).toEqual([
		{ name: "a", start: 0, end: 1.5 },
		{ name: "c", start: 1.75, end: 2 },
	]);
});

test("leaves a track without clips in the span as it was", () => {
	expect(joinClips({ ...track, clips: [] }, 0, 1)).toEqual({ ...track, clips: [] });
});
