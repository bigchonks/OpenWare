import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";
import { averaged } from "./logic/averaged.ts";
import { paddedToLongest } from "./logic/padded-to-longest.ts";
import { quantized } from "./logic/quantized.ts";

const samples = (...values: number[]) => Float32Array.from(values);
/** Each track's name, channel count, pan and rate. */
const tracks = () => project.tracks.map((t) => [t.name, t.channels.length, t.pan, t.sampleRate]);
test("The logic pads, averages and rounds samples as the formats store them", () => {
	expect(paddedToLongest([samples(1, 2), undefined])).toEqual([samples(1, 2), samples(0, 0)]);
	expect(averaged([samples(1, 0.5), samples(0, 0.5)])).toEqual(samples(0.5, 0.5));
	expect(quantized(samples(1, -1, 0.1), "pcm16")).toEqual(samples(32767 / 32768, -1, 3277 / 32768));
	expect(quantized(samples(0.1), "float32")).toEqual(samples(0.1));
});
test("Make Stereo Track joins clips that line up and refuses others; Split Stereo to Mono undoes it centred", async () => {
	const tool = createSession();
	addTrack("a", 4, [samples(1, 1, 1, 1)]);
	addTrack("b", 4, [samples(0.5, 0.5)], [{ name: "b", start: 0, end: 0.5 }]);
	await expect(tool.run("track.make-stereo", { track: 0 })).rejects.toThrow("clips line up");
	await tool.run("track.delete", { track: 1 });
	addTrack("c", 4, [samples(0.5, 0.5)], [{ name: "c", start: 0, end: 1 }]);
	await tool.run("track.make-stereo", { track: 1 });
	expect(tracks().map(([name]) => name)).toEqual(["a", "c"]);
	await tool.run("track.make-stereo", { track: 0 });
	expect(tracks()).toEqual([["a", 2, 0, 4]]);
	await tool.run("track.split-stereo-to-mono", { track: 0 });
	expect(tracks()).toEqual(Array(2).fill(["a", 1, 0, 4]));
	expect(project.tracks[1]?.channels[0]).toEqual(samples(0.5, 0.5, 0, 0));
});
test("Rate and Format change a track in place, and Mix and Render to New Track keeps the tracks", async () => {
	const tool = createSession();
	addTrack("tone", 8, [samples(0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8)]);
	await tool.run("track.rate", { track: 0, rate: 4 });
	expect(tool.state().tracks[0]).toMatchObject({ rate: 4, clips: [{ start: 0, end: 2 }] });
	await tool.run("track.format", { track: 0, format: "pcm24" });
	expect(tool.state().tracks[0]).toMatchObject({ format: "pcm24" });
	await expect(tool.run("track.format", { track: 0, format: "pcm8" })).rejects.toThrow("pcm8");
	await tool.run("select.all");
	await tool.run("tracks.mix-and-render-new");
	expect(tracks().map(([name]) => name)).toEqual(["tone", "tone"]);
	expect(project.tracks[1]?.clips).toEqual([{ name: "tone", start: 0, end: 2 }]);
	expect(tool.state().history.steps.at(-1)?.name).toBe("Mix and Render to New Track");
});
