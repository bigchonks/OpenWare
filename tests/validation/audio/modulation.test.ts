import { type Audio, correlation, lengthSeconds, windowLevelsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, fixtureAudio, openEditor, selectAll, TOLERANCE } from "./support.ts";

/** How many times a second a series of window levels rises through its middle value. */
function risesPerSecond(levels: number[], windowSeconds: number): number {
	const middle = (Math.max(...levels) + Math.min(...levels)) / 2;
	const rises: number[] = [];
	for (let i = 1; i < levels.length; i++) {
		const before = (levels[i - 1] as number) - middle;
		const after = (levels[i] as number) - middle;
		if (before < 0 && after >= 0) rises.push((i - 1 + before / (before - after)) * windowSeconds);
	}
	const first = rises[0];
	const last = rises.at(-1);
	if (first === undefined || last === undefined || last === first) return 0;
	return (rises.length - 1) / (last - first);
}

const samples = (audio: Audio): Float32Array => audio.channels[0] ?? new Float32Array();

const range = (levels: number[]): number => Math.max(...levels) - Math.min(...levels);

test("audio.modulation.phaser", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.phaser");
	const [audio, original] = await Promise.all([exported(tool), fixtureAudio("tone.wav")]);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(correlation(samples(audio), samples(original)), "correlation").toBeLessThan(0.95);
});

test("audio.modulation.tremolo", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.tremolo");
	const levels = windowLevelsDb(await exported(tool), 0.01);
	expectNear(risesPerSecond(levels, 0.01), 4, 4 * TOLERANCE.aboutFrequency, "rises a second");
	expect(range(levels), "level range (dB)").toBeGreaterThanOrEqual(3);
});

test("audio.modulation.wahwah", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.wahwah");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(range(windowLevelsDb(audio, 0.01)), "level range (dB)").toBeGreaterThanOrEqual(3);
});
