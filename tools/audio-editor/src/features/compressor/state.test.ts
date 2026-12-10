import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

const levelDb = (sample: number | undefined) => Math.round(20 * Math.log10(Math.abs(sample ?? 0)));
test("Compressor lowers the level above the threshold by the ratio once it follows it, then adds the make-up gain", async () => {
	const tool = createSession();
	// A steady level of -6 dB, square so its RMS level is its peak.
	addTrack("square", 1000, [Float32Array.from({ length: 1000 }, (_, i) => (i % 2 ? -0.5 : 0.5))]);
	await tool.run("select.all");
	const settings = {
		threshold: -26,
		ratio: 4,
		kneeWidth: 0,
		attack: 0,
		lookahead: 0,
		makeUpGain: 3,
	};
	await tool.run("effect.compressor", settings);
	// 20 dB over the threshold comes out 5 dB over it, 15 dB lower, then 3 dB higher.
	expect(levelDb(project.tracks[0]?.channels[0]?.[500])).toBe(-18);
});
test("Compressor leaves audio below the threshold and its knee as it is", async () => {
	const tool = createSession();
	addTrack("quiet", 1000, [new Float32Array(1000).fill(0.1)]);
	await tool.run("select.all");
	await tool.run("effect.compressor", { threshold: -10 });
	expect(project.tracks[0]?.channels[0]?.every((sample) => Math.abs(sample - 0.1) < 1e-6)).toBe(
		true,
	);
});
