import { rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { exported, fixtureAudio, openEditor, selectAll } from "./support.ts";

test("audio.noise-gate.gate", async () => {
	const tool = await openEditor("noisy.wav");
	await selectAll(tool);
	await tool.run("effect.noise-gate", { gateThreshold: -30 });
	const [audio, original] = await Promise.all([exported(tool), fixtureAudio("noisy.wav")]);
	const change = (span: { start: number; end: number }) =>
		rmsDb(audio, span) - rmsDb(original, span);
	expect(change({ start: 0, end: 0.4 }), "change of 0 to 0.4 s").toBeLessThanOrEqual(-20);
	expect(Math.abs(change({ start: 0.7, end: 1.3 })), "change of 0.7 to 1.3 s").toBeLessThan(1);
});
