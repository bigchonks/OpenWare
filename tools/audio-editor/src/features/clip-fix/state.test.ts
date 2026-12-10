import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Clip Fix lowers the audio and rebuilds a clipped peak above the clipping level", async () => {
	const tool = createSession();
	const sine = Float32Array.from({ length: 400 }, (_, i) =>
		Math.max(-1, Math.min(1, 1.5 * Math.sin((2 * Math.PI * i) / 100))),
	);
	addTrack("clipped", 100, [sine]);
	await tool.run("select.all");
	await tool.run("effect.clip-fix", { reduceAmplitudeToAllowForRestoredPeaks: -6 });
	const fixed = Array.from(project.tracks[0]?.channels[0] ?? []);
	expect(fixed[10]).toBeCloseTo(0.5 * 1.5 * Math.sin(Math.PI / 5), 2);
	expect(Math.max(...fixed)).toBeGreaterThan(0.7);
	expect(Math.max(...fixed)).toBeLessThan(0.8);
	expect(fixed.filter((sample) => sample === Math.max(...fixed)).length).toBe(4);
});
