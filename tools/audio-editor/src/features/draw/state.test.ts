import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project, setProject } from "../../model/project.ts";

test("F3 chooses the Draw tool: zoomed in to samples, it sets one inside a clip or smooths around it", async () => {
	const tool = createSession();
	addTrack("flat", 100, [new Float32Array(100).fill(0.5)], [{ name: "flat", start: 0.2, end: 1 }]);
	await tool.run("tool.draw");
	expect(tool.state().tool).toBe("draw");
	const draw = (args: object) => tool.run("track.draw", { track: 0, time: 0.5, ...args });
	const samples = () => [...(project.tracks[0]?.channels[0] ?? [])];
	// At 40 pixels a second, a 100 Hz track's samples are under half a pixel each.
	setProject("view", "width", 40);
	await expect(draw({ value: 1 })).rejects.toThrow(/zoom in/);
	setProject("view", "width", 1000);
	await draw({ time: 0.1, value: 1 });
	expect(samples().every((each) => each === 0.5)).toBe(true);
	await draw({ value: -2 });
	expect(samples()[50]).toBe(-1);
	expect(tool.state().history.steps.at(-1)?.name).toBe("Sample Edit");
	await draw({ smooth: true });
	expect(samples()[50]).toBeCloseTo(-0.3 + 0.7 * (2 / 7), 6);
	expect(samples()[45]).toBe(0.5);
	expect(samples()[49]).toBeGreaterThan(0.2);
	expect(samples()[49]).toBeLessThan(0.5);
});
