import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { project } from "../../model/project.ts";

test("Rhythm Track's Duration follows the bars, with a beat sound starting on every beat", async () => {
	const tool = createSession();
	const bars = { tempo: 240, beatsPerBar: 2, numberOfBars: 2, startTimeOffset: 0.5 };
	expect(
		await tool.run("effect.settings", { effect: "generate.rhythm-track", settings: bars }),
	).toHaveProperty("duration", 1.5);
	await tool.run("generate.rhythm-track", bars);
	const samples = project.tracks[0]?.channels[0] ?? new Float32Array();
	const starts = [0.5, 0.75, 1, 1.25].map((time) => samples[Math.round(time * 44100)]?.toFixed(1));
	expect(starts.join()).toBe("0.8,0.8,0.8,0.8");
	expect(samples.subarray(0, 22050).every((sample) => sample === 0)).toBe(true);
	expect(samples.length).toBe(66150);
});
