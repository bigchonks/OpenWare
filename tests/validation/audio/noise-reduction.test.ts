import { rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	decoded,
	expectSameAudio,
	exported,
	makeNoisy,
	openFiles,
	problemAfter,
	random,
	select,
	selectAll,
} from "./support.ts";

test("audio.noise-reduction.reduce", async () => {
	const noisy = makeNoisy(random("audio.noise-reduction.reduce"));
	const tool = await openFiles(noisy.file);
	await select(tool, 0, 0.5);
	await tool.run("effect.get-noise-profile");
	await selectAll(tool);
	await tool.run("effect.noise-reduction", { noiseReduction: 12 });
	const audio = await exported(tool);
	const original = await decoded(noisy.file);
	const [noise, tone] = [
		{ start: 0, end: 0.4 },
		{ start: 0.7, end: 1.3 },
	];
	const fall = rmsDb(original, noise) - rmsDb(audio, noise);
	expect(fall, "fall of the noise").toBeGreaterThanOrEqual(9);
	expect(Math.abs(rmsDb(audio, tone) - rmsDb(original, tone)), "change of the tone").toBeLessThan(
		1,
	);
});

test("audio.noise-reduction.no-profile", async () => {
	const noisy = makeNoisy(random("audio.noise-reduction.no-profile"));
	const tool = await openFiles(noisy.file);
	await selectAll(tool);
	const problem = await problemAfter(tool, () => tool.run("effect.noise-reduction"));
	expect(problem, "the alert asks for a noise profile first").toMatch(/noise profile/i);
	expectSameAudio(await exported(tool), await decoded(noisy.file));
});
