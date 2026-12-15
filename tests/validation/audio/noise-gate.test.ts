import { rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { decoded, exported, makeNoisy, openFiles, random, selectAll } from "./support.ts";

test("audio.noise-gate.gate", async () => {
	const noisy = makeNoisy(random("audio.noise-gate.gate"));
	const tool = await openFiles(noisy.file);
	await selectAll(tool);
	await tool.run("effect.noise-gate", { gateThreshold: -30 });
	const [audio, original] = await Promise.all([exported(tool), decoded(noisy.file)]);
	const change = (span: { start: number; end: number }) =>
		rmsDb(audio, span) - rmsDb(original, span);
	expect(change({ start: 0, end: 0.4 }), "change of 0 to 0.4 s").toBeLessThanOrEqual(-20);
	expect(Math.abs(change({ start: 0.7, end: 1.3 })), "change of 0.7 to 1.3 s").toBeLessThan(1);
});
