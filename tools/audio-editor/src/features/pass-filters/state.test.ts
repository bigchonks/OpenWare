import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Pass filters let a steady level through Low-Pass Filter and block it with High-Pass Filter", async () => {
	const tool = createSession();
	addTrack("steady", 1000, [new Float32Array(1000).fill(0.5)]);
	await tool.run("select.all");
	await tool.run("effect.low-pass", { frequency: 50, rollOff: 36 });
	expect(project.tracks[0]?.channels[0]?.[999]).toBeCloseTo(0.5, 3);
	await tool.run("effect.high-pass", { frequency: 50 });
	expect(project.tracks[0]?.channels[0]?.[999]).toBeCloseTo(0, 3);
});
