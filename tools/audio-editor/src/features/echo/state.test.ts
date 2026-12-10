import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Echo repeats each sample after the delay at the decayed level, keeping the selection's length", async () => {
	const tool = createSession();
	addTrack("click", 4, [Float32Array.of(1, 0, 0, 0, 0)]);
	await tool.run("select.all");
	await tool.run("effect.echo", { delayTime: 0.5, decayFactor: 0.5 });
	expect(Array.from(project.tracks[0]?.channels[0] ?? [])).toEqual([1, 0, 0.5, 0, 0.25]);
});
