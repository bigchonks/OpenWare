import { expect, test } from "vitest";
import { deleteSpan } from "./delete-span.ts";

const track = {
	sampleRate: 4,
	channels: [new Float32Array([1, 2, 3, 4, 5, 6, 7, 8])],
	clips: [{ name: "a", start: 0, end: 2 }],
};

test("closes up the removed time and keeps a clip boundary at the cut", () => {
	const { channels, clips } = deleteSpan(track, 0.5, 1.5);
	expect(Array.from(channels[0] ?? []).slice(0, 4)).toEqual([1, 2, 7, 8]);
	expect(clips).toEqual([
		{ name: "a", start: 0, end: 0.5 },
		{ name: "a", start: 0.5, end: 1 },
	]);
});

test("removes a clip inside the span and leaves a later one where it is", () => {
	const two = {
		...track,
		clips: [...track.clips.map((c) => ({ ...c, end: 0.5 })), { name: "b", start: 1, end: 2 }],
	};
	expect(deleteSpan(two, 0, 0.75).clips).toEqual([{ name: "b", start: 1, end: 2 }]);
});

test("leaves a track as it was for an empty span", () => {
	expect(deleteSpan(track, 0.5, 0.5)).toBe(track);
});
