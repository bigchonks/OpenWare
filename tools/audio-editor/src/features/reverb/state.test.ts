import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

const peak = (samples: Float32Array) => samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
test("Reverb leaves a decaying tail after a burst, inside the selection, and Wet Only drops the burst", async () => {
	const tool = createSession();
	const burst = Float32Array.from({ length: 8000 }, (_, i) => (i < 800 ? Math.sin(i / 3) : 0));
	addTrack("burst", 8000, [burst]);
	await tool.run("select.time", { start: 0, end: 0.5, tracks: [0] });
	await tool.run("effect.reverb", { wetOnly: true, preDelay: 0 });
	const out = project.tracks[0]?.channels[0] ?? new Float32Array();
	expect(peak(out.subarray(1000, 2000))).toBeGreaterThan(peak(out.subarray(3000, 4000)));
	expect(peak(out.subarray(3000, 4000))).toBeGreaterThan(0.001);
	expect(peak(out.subarray(4000))).toBe(0);
	expect(Math.abs((out[100] ?? 0) - (burst[100] ?? 0))).toBeGreaterThan(0.01);
});

test("Reverb's Vocal I preset gives that room's settings", async () => {
	const tool = createSession();
	const vocal = await tool.run("effect.settings", { effect: "effect.reverb", preset: "Vocal I" });
	expect(vocal).toMatchObject({ roomSize: 70, preDelay: 20, wetGain: -12 });
});
