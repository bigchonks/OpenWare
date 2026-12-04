import { sameSamples } from "@openware/e2e/audio";
import {
	choose,
	expect,
	expectNear,
	exportAudio,
	fixtureAudio,
	importEach,
	selectAll,
	test,
} from "./support.ts";

test("audio.reverse.samples", async ({ app }) => {
	await importEach(app, "ramp.wav");
	await selectAll(app);
	await choose(app, "Effect", "Special", "Reverse");
	const audio = await exportAudio(app);
	const ramp = await fixtureAudio("ramp.wav");
	const reversed = Float32Array.from(ramp.channels[0] ?? []).reverse();
	const samples = audio.channels[0] ?? new Float32Array();
	expect(audio.channels).toHaveLength(1);
	expect(sameSamples(samples, reversed)).toBe(true);
	expectNear(samples[0] ?? 0, 0.5, 0.001, "first sample");
	expectNear(samples.at(-1) ?? 0, -0.5, 0.001, "last sample");
});
