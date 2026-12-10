import { expect, test } from "vitest";
import { insertAudio } from "./insert-audio.ts";

const track = {
	sampleRate: 4,
	channels: [new Float32Array([1, 2, 3, 4])],
	clips: [{ name: "a", start: 0, end: 1 }],
};
const piece = {
	sampleRate: 4,
	channels: [new Float32Array([9, 9])],
	clips: [{ name: "p", start: 0, end: 0.5 }],
};

test("joins a clip it is inserted into and moves the later samples right", () => {
	const { channels, clips } = insertAudio(track, 0.5, piece);
	expect(Array.from(channels[0] ?? [])).toEqual([1, 2, 9, 9, 3, 4]);
	expect(clips).toEqual([{ name: "a", start: 0, end: 1.5 }]);
});

test("brings its own clip into empty space after silence", () => {
	const { channels, clips } = insertAudio(track, 1.5, piece);
	expect(Array.from(channels[0] ?? [])).toEqual([1, 2, 3, 4, 0, 0, 9, 9]);
	expect(clips.map((clip) => [clip.name, clip.start, clip.end])).toEqual([
		["a", 0, 1],
		["p", 1.5, 2],
	]);
});

test("converts the piece to the track's rate", () => {
	const slow = { ...piece, sampleRate: 2, channels: [new Float32Array([9, 8])] };
	expect(Array.from(insertAudio(track, 1, slow).channels[0] ?? [])).toEqual([
		1, 2, 3, 4, 9, 9, 8, 8,
	]);
});
