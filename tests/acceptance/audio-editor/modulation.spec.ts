import { expect, test } from "@openware/e2e";
import { type Audio, correlation, lengthSeconds, windowLevelsDb } from "@openware/e2e/audio";
import {
	applyEffect,
	expectNear,
	exportAudio,
	fixtureAudio,
	openWith,
	selectAll,
	TOLERANCE,
} from "./support.ts";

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

test("audio.modulation.phaser", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Distortion and Modulation", "Phaser"]);
	const audio = await exportAudio(page, tool);
	const original = await fixtureAudio("tone.wav");
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length (s)");
	expect(correlation(samples(audio), samples(original))).toBeLessThan(0.95);
});

test("audio.modulation.tremolo", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Distortion and Modulation", "Tremolo"]);
	const levels = windowLevelsDb(await exportAudio(page, tool), 0.01);
	expectNear(risesPerSecond(levels, 0.01), 4, 4 * TOLERANCE.aboutFrequency, "rises a second");
	expect(range(levels)).toBeGreaterThanOrEqual(3);
});

test("audio.modulation.wahwah", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Distortion and Modulation", "Wahwah"]);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length (s)");
	expect(range(windowLevelsDb(audio, 0.01))).toBeGreaterThanOrEqual(3);
});
