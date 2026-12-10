import { expect, test } from "vitest";
import { splitClips } from "./split-clips.ts";

const clips = [{ name: "a", start: 0, end: 1 }];

test("splits the clip a time falls inside, and no clip at its edge", () => {
	expect(splitClips(clips, 0.5)).toEqual([
		{ name: "a", start: 0, end: 0.5 },
		{ name: "a", start: 0.5, end: 1 },
	]);
	expect(splitClips(clips, 1)).toEqual(clips);
});
