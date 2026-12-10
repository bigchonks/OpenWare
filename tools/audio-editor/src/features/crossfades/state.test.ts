import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

describe("crossfades", () => {
	it("refuse Crossfade Clips without a clip boundary in the selection", async () => {
		const tool = createSession();
		addTrack("tone", 10, [new Float32Array(10)]);
		await tool.run("select.all");
		await expect(tool.run("effect.crossfade-clips")).rejects.toThrow(/touching clips/);
	});
});
