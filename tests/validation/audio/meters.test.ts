import { expect, test } from "vitest";
import { expectNear, openEditor, TOLERANCE, wait } from "./support.ts";

test("audio.meters.level", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("transport.play");
	await wait(tool, 0.5);
	const levels = tool.state().meters.playback;
	expect(levels.length, "levels the meter reads").toBeGreaterThan(0);
	for (const level of levels) expectNear(level, -6, TOLERANCE.aboutLevel, "the meter's peak");
});

test("audio.meters.clip", async () => {
	const tool = await openEditor("clipped.wav");
	expect(tool.state().meters.clipped, "the clip indicator before playing").toBe(false);
	await tool.run("transport.play");
	await wait(tool, 1.5);
	expect(tool.state().transport.state, "played to the end").toBe("stopped");
	expect(tool.state().meters.clipped, "the clip indicator").toBe(true);
	await tool.run("meter.reset-clip");
	expect(tool.state().meters.clipped, "the clip indicator after the click").toBe(false);
});
