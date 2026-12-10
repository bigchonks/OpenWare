import { expect, test } from "vitest";
import { copySpan } from "./copy-span.ts";

test("copies the samples and the clip parts inside the span, from 0 s", () => {
	const track = {
		sampleRate: 4,
		channels: [new Float32Array([1, 2, 3, 4, 5, 6])],
		clips: [{ name: "a", start: 0.5, end: 1.5 }],
	};
	const piece = copySpan(track, 0.25, 1);
	expect(Array.from(piece.channels[0] ?? [])).toEqual([2, 3, 4]);
	expect(piece.clips).toEqual([{ name: "a", start: 0.25, end: 0.75 }]);
});
