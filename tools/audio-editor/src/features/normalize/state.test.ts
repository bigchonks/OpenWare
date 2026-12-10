import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Normalize centres each channel on 0.0 and scales the louder one's peak to the level", async () => {
	const tool = createSession();
	addTrack("offset", 4, [Float32Array.of(0.3, 0.1, 0.3, 0.1), Float32Array.of(0, 0.1, 0, -0.1)]);
	await tool.run("select.all");
	await tool.run("effect.normalize", { peakAmplitude: -6.0206 });
	const [left, right] = project.tracks[0]?.channels ?? [];
	expect(Array.from(left ?? [], (s) => s.toFixed(3)).join()).toBe("0.500,-0.500,0.500,-0.500");
	expect(right?.[1]).toBeCloseTo(0.5, 3);
});
