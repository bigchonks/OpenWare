import { expect, test } from "vitest";
import { packProject } from "./pack-project.ts";
import { unpackProject } from "./unpack-project.ts";

const track = {
	name: "tone",
	sampleRate: 8000,
	channels: [new Float32Array([0.5, -0.25, 1]), new Float32Array([0, 0.125, -1])],
	clips: [{ name: "tone", start: 0.25, end: 0.5 }],
};

test("a packed project unpacks to the same tracks, samples, clips and tags", () => {
	const tags: [string, string][] = [["ARTIST", "Suite Fixtures"]];
	expect(unpackProject(packProject({ tracks: [track], tags }))).toEqual({ tracks: [track], tags });
});

test("a file that is not a project cannot be unpacked", () => {
	expect(() => unpackProject(new Uint8Array([1, 2, 3]))).toThrow();
});
