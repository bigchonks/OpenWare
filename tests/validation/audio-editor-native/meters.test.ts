import { expect, test } from "vitest";
import { db, emptyEditor, expectNear, random, TOLERANCE, wait } from "../audio/support.ts";
import { feedTestInput } from "./support.ts";

test("audio.meters.input", async () => {
	const tool = await emptyEditor();
	const input = await feedTestInput(tool, random("audio.meters.input"));
	await tool.run("meter.monitor", { on: true });
	expect(tool.state().meters.monitoring, "monitoring Test Input").toBe(true);
	await wait(tool, 0.5);
	const levels = tool.state().meters.recording ?? [];
	expect(levels.length, "levels the Recording meter reads").toBeGreaterThan(0);
	for (const level of levels) {
		expectNear(level, db(input.amplitude), TOLERANCE.aboutLevel, "the Recording meter's peak");
	}
});
