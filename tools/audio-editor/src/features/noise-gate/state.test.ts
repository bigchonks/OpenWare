import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

/** The largest sample size of the first track from sample `from` to before `to`. */
const peak = (from: number, to: number) =>
	(project.tracks[0]?.channels[0] ?? new Float32Array())
		.slice(from, to)
		.reduce((top, sample) => Math.max(top, Math.abs(sample)), 0);
test("Noise Gate lowers quiet audio by the level reduction, keeps loud audio, and analyzes the noise level", async () => {
	const tool = createSession();
	// A quiet second, then a loud one.
	const audio = Float32Array.from(
		{ length: 16000 },
		(_, i) => (i < 8000 ? 0.01 : 0.5) * Math.sin(i / 3),
	);
	addTrack("gate", 8000, [audio]);
	await tool.run("select.all");
	await tool.run("effect.noise-gate", { gateThreshold: -30, levelReduction: -20 });
	expect(peak(0, 7000)).toBeCloseTo(0.001, 4);
	expect(peak(8000, 16000)).toBeCloseTo(0.5, 2);
	// The gate opens over the attack time ahead of the loud part.
	expect(peak(7950, 8000)).toBeGreaterThan(0.002);
	await tool.run("select.time", { start: 0, end: 0.5 });
	const analysis = await tool.run("effect.noise-gate", { selectFunction: "analyze-noise-level" });
	expect(analysis).toEqual({ message: expect.stringContaining("-60.0 dB") });
	expect(peak(0, 7000)).toBeCloseTo(0.001, 4);
});
