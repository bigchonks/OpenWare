import { expect, test } from "vitest";
import {
	db,
	expectNear,
	makeClipped,
	makeTone,
	openFiles,
	random,
	TOLERANCE,
	wait,
} from "./support.ts";

test("audio.meters.level", async () => {
	const tone = makeTone(random("audio.meters.level"));
	const tool = await openFiles(tone.file);
	await tool.run("transport.play");
	await wait(tool, 0.5);
	const levels = tool.state().meters.playback;
	expect(levels.length, "levels the meter reads").toBeGreaterThan(0);
	const peak = db(tone.amplitude);
	for (const level of levels) expectNear(level, peak, TOLERANCE.aboutLevel, "the meter's peak");
});

test("audio.meters.clip", async () => {
	const clipped = makeClipped(random("audio.meters.clip"));
	const tool = await openFiles(clipped.file);
	expect(tool.state().meters.clipped, "the clip indicator before playing").toBe(false);
	await tool.run("transport.play");
	await wait(tool, clipped.seconds + 0.5);
	expect(tool.state().transport.state, "played to the end").toBe("stopped");
	expect(tool.state().meters.clipped, "the clip indicator").toBe(true);
	await tool.run("meter.reset-clip");
	expect(tool.state().meters.clipped, "the clip indicator after the click").toBe(false);
});
