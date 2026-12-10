import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

describe("Filter Curve EQ", () => {
	it("loads its factory presets and starts flat", async () => {
		const tool = createSession();
		addTrack("tone", 8000, [new Float32Array(8000)]);
		await tool.run("select.all");
		const settings = (preset?: string) =>
			tool.run("effect.settings", { effect: "effect.filter-curve", ...(preset && { preset }) });
		expect(await settings()).toEqual({ points: [] });
		const telephone = (await settings("Telephone")) as { points: unknown[] };
		expect(telephone.points[0]).toEqual({ frequency: 200, gain: -30 });
	});
});
