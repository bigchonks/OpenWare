import { peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	problemAfter,
	select,
	TOLERANCE,
} from "./support.ts";

test("audio.repair.click", async () => {
	const tool = await openEditor("clicks.wav");
	await select(tool, 0.2499, 0.2501);
	await tool.run("effect.repair");
	const audio = await exported(tool);
	const repaired = peakDb(audio, { start: 0.2495, end: 0.2505 });
	expect(repaired, "peak of 0.2495 to 0.2505 s").toBeLessThan(20 * Math.log10(0.55));
	expectNear(peakDb(audio, { start: 0.499, end: 0.501 }), 0, TOLERANCE.level, "click at 0.5 s");
	expectNear(peakDb(audio, { start: 0.749, end: 0.751 }), 0, TOLERANCE.level, "click at 0.75 s");
});

test("audio.repair.too-long", async () => {
	const tool = await openEditor("clicks.wav");
	await select(tool, 0.2, 0.3);
	expect(await problemAfter(tool, () => tool.run("effect.repair"))).toContain("128");
	expectSameAudio(await exported(tool), await fixtureAudio("clicks.wav"));
});
