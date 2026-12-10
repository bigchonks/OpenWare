import { expect, test } from "vitest";
import { uniqueNames } from "./unique-names.ts";

test("names each file after its track, numbering a name that is taken", () => {
	expect(uniqueNames(["drums", "bass", "Drums", "drums"], "wav")).toEqual([
		"drums.wav",
		"bass.wav",
		"Drums 2.wav",
		"drums 3.wav",
	]);
});

test("replaces what a file name cannot hold, and names a nameless track", () => {
	expect(uniqueNames(["a/b:c", "  "], "wav")).toEqual(["a_b_c.wav", "untitled.wav"]);
});
