import { sameSamples } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	decoded,
	detachAtSilences,
	exported,
	makeGap,
	openFiles,
	RATE,
	random,
	select,
} from "../audio/support.ts";

test("audio.reverse.bug-lost-in-gap", async () => {
	const gap = makeGap(random("audio.reverse.bug-lost-in-gap"));
	const tool = await openFiles(gap.file);
	await detachAtSilences(tool, gap);
	// Reaching further into the second clip, so its audio lands in the gap.
	const [from, to] = [gap.ends - 0.1, gap.resumes + 0.3];
	await select(tool, from, to);
	await tool.run("effect.reverse");
	const expected = Float32Array.from((await decoded(gap.file)).channels[0] ?? []);
	expected.subarray(Math.round(from * RATE), Math.round(to * RATE)).reverse();
	const turned = (await exported(tool)).channels[0] ?? new Float32Array();
	expect(sameSamples(turned, expected), "only the selection reversed").toBe(true);
});
