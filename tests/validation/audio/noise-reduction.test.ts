import { rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	problemAfter,
	select,
	selectAll,
} from "./support.ts";

test("audio.noise-reduction.reduce", async () => {
	const tool = await openEditor("noisy.wav");
	await select(tool, 0, 0.5);
	await tool.run("effect.get-noise-profile");
	await selectAll(tool);
	await tool.run("effect.noise-reduction", { noiseReduction: 12 });
	const audio = await exported(tool);
	const noisy = await fixtureAudio("noisy.wav");
	const [noise, tone] = [
		{ start: 0, end: 0.4 },
		{ start: 0.7, end: 1.3 },
	];
	expect(rmsDb(noisy, noise) - rmsDb(audio, noise), "fall of the noise").toBeGreaterThanOrEqual(9);
	expect(Math.abs(rmsDb(audio, tone) - rmsDb(noisy, tone)), "change of the tone").toBeLessThan(1);
});

test("audio.noise-reduction.no-profile", async () => {
	const tool = await openEditor("noisy.wav");
	await selectAll(tool);
	const problem = await problemAfter(tool, () => tool.run("effect.noise-reduction"));
	expect(problem, "the alert asks for a noise profile first").toMatch(/noise profile/i);
	expectSameAudio(await exported(tool), await fixtureAudio("noisy.wav"));
});
