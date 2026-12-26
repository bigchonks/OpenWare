import { sameSamples } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	decoded,
	expectNear,
	exported,
	makeRamp,
	openFiles,
	RATE,
	random,
	select,
	selectAll,
	setCursor,
	waveTrack,
} from "./support.ts";

test("audio.reverse.samples", async () => {
	const ramp = makeRamp(random("audio.reverse.samples"));
	const tool = await openFiles(ramp.file);
	await selectAll(tool);
	await tool.run("effect.reverse");
	const audio = await exported(tool);
	const original = await decoded(ramp.file);
	const reversed = Float32Array.from(original.channels[0] ?? []).reverse();
	const samples = audio.channels[0] ?? new Float32Array();
	expect(audio.channels).toHaveLength(1);
	expect(sameSamples(samples, reversed), "the ramp reversed").toBe(true);
	expectNear(samples[0] ?? 0, ramp.high, 0.001, "first sample");
	expectNear(samples.at(-1) ?? 0, ramp.low, 0.001, "last sample");

	// Part of a track split into two clips turns round as a whole, and what is not selected stays.
	const parted = await openFiles(ramp.file);
	await setCursor(parted, 0.3);
	await parted.run("clip.split");
	expect(waveTrack(parted).clips).toHaveLength(2);
	const [from, to] = [0.1, ramp.seconds - 0.1];
	await select(parted, from, to);
	await parted.run("effect.reverse");
	const expected = Float32Array.from(original.channels[0] ?? []);
	expected.subarray(Math.round(from * RATE), Math.round(to * RATE)).reverse();
	const turned = (await exported(parted)).channels[0] ?? new Float32Array();
	expect(sameSamples(turned, expected), "only the selection reversed").toBe(true);
	const starts = waveTrack(parted).clips.map((clip) => clip.start);
	expect(starts, "the clips in time order").toEqual([...starts].sort((a, b) => a - b));
});
