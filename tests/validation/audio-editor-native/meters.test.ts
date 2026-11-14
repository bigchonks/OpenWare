import { expect, test } from "vitest";
import { emptyEditor, expectNear, TOLERANCE, wait } from "../audio/support.ts";
import { feedTestInput } from "./support.ts";

test("audio.meters.input", async () => {
	const tool = await emptyEditor();
	await feedTestInput(tool);
	await tool.run("meter.monitor", { on: true });
	expect(tool.state().meters.monitoring, "monitoring Test Input").toBe(true);
	await wait(tool, 0.5);
	const levels = tool.state().meters.recording ?? [];
	expect(levels.length, "levels the Recording meter reads").toBeGreaterThan(0);
	for (const level of levels) {
		expectNear(level, -6, TOLERANCE.aboutLevel, "the Recording meter's peak");
	}
});
