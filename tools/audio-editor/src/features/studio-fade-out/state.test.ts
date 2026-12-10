import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Studio Fade Out fades steady audio along a falling curve to silence", async () => {
	const tool = createSession();
	addTrack("dc", 1000, [new Float32Array(1001).fill(1)]);
	await tool.run("select.all");
	await tool.run("effect.studio-fade-out");
	const samples = project.tracks[0]?.channels[0] ?? new Float32Array();
	expect([0, 500, 1000].map((i) => samples[i]?.toFixed(2)).join()).toBe("1.00,0.25,0.00");
});
