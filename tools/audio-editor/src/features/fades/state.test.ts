import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("fades fade in from silence and out to silence linearly across the selection, each one undo step", async () => {
	const tool = createSession();
	addTrack("ones", 4, [new Float32Array(5).fill(1)]);
	await tool.run("select.all");
	await tool.run("effect.fade-in");
	expect(Array.from(project.tracks[0]?.channels[0] ?? [])).toEqual([0, 0.25, 0.5, 0.75, 1]);
	await tool.run("effect.fade-out");
	expect(Array.from(project.tracks[0]?.channels[0] ?? [])).toEqual([0, 0.1875, 0.25, 0.1875, 0]);
	const steps = tool.state().history.steps.map((step) => step.name);
	expect(steps.slice(-2)).toEqual(["Fade In", "Fade Out"]);
});
