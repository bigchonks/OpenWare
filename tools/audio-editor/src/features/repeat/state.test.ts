import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Repeat adds copies of the selected audio straight after it, moving later audio and selecting the result", async () => {
	const tool = createSession();
	addTrack("ramp", 4, [Float32Array.of(1, 2, 3, 4)]);
	await tool.run("select.time", { start: 0.25, end: 0.75, tracks: [0] });
	await tool.run("effect.repeat", { numberOfRepeatsToAdd: 2 });
	expect(
		Array.from(project.tracks[0]?.channels[0] ?? [])
			.slice(0, 8)
			.join(),
	).toBe("1,2,3,2,3,2,3,4");
	expect(project.tracks[0]?.clips.at(-1)?.end).toBe(2);
	expect([project.selection.start, project.selection.end].join()).toBe("0.25,1.75");
	expect(tool.state().history.steps.at(-1)?.name).toBe("Repeat");
});
