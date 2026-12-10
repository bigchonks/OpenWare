import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

describe("Paulstretch", () => {
	it("stretches the selection and selects the result", async () => {
		const tool = createSession();
		addTrack("noise", 1000, [Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i))]);
		await tool.run("select.all");
		await tool.run("effect.paulstretch", { stretchFactor: 2, timeResolution: 0.1 });
		const end = project.tracks[0]?.clips.at(-1)?.end ?? 0;
		expect(end).toBeGreaterThan(1.8);
		expect(end).toBeLessThan(2.2);
	});
});
