import { peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	decoded,
	expectNear,
	expectSameAudio,
	exported,
	hundredths,
	makeClicks,
	openFiles,
	problemAfter,
	random,
	select,
	TOLERANCE,
} from "./support.ts";

test("audio.repair.click", async () => {
	const clicks = makeClicks(random("audio.repair.click"));
	const [first = 0, ...others] = clicks.clicks;
	const tool = await openFiles(clicks.file);
	await select(tool, first - 0.0001, first + 0.0001);
	await tool.run("effect.repair");
	const audio = await exported(tool);
	const repaired = peakDb(audio, { start: first - 0.0005, end: first + 0.0005 });
	// No higher than the tone, within a tenth of its level.
	const bound = db(1.1 * clicks.amplitude);
	expect(repaired, `peak of ${first - 0.0005} to ${first + 0.0005} s`).toBeLessThan(bound);
	for (const at of others) {
		const click = peakDb(audio, { start: at - 0.001, end: at + 0.001 });
		expectNear(click, 0, TOLERANCE.level, `click at ${at.toFixed(4)} s`);
	}
});

test("audio.repair.too-long", async () => {
	const values = random("audio.repair.too-long");
	const clicks = makeClicks(values);
	const start = hundredths(values, 0.1, clicks.seconds - 0.2);
	const tool = await openFiles(clicks.file);
	await select(tool, start, start + 0.1);
	expect(await problemAfter(tool, () => tool.run("effect.repair"))).toContain("128");
	expectSameAudio(await exported(tool), await decoded(clicks.file));
});
