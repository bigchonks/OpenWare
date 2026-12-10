import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

const tone = () => Float32Array.from({ length: 4410 }, (_, i) => Math.sin(i / 10) * 0.5);

describe("modulation effects", () => {
	it("shift the right channel's LFO by half a turn", async () => {
		const tool = createSession();
		addTrack("stereo", 44100, [tone(), tone()]);
		await tool.run("select.all");
		await tool.run("effect.wahwah", { lfoFrequency: 4 });
		const [left, right] = project.tracks[0]?.channels ?? [];
		expect(left?.[2000]).not.toBeCloseTo(right?.[2000] ?? 0);
	});
});
