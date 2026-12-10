import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

describe("Auto Duck", () => {
	it("lowers the music while the voice below it speaks", async () => {
		const tool = createSession();
		addTrack("music", 1000, [new Float32Array(3000).fill(0.5)]);
		addTrack("voice", 1000, [
			Float32Array.from({ length: 3000 }, (_, i) => (i >= 1000 && i < 2000 ? 0.5 : 0)),
		]);
		await tool.run("select.time", { start: 0, end: 3, tracks: [0] });
		await tool.run("effect.auto-duck", { innerFadeDownLength: 0, innerFadeUpLength: 0 });
		const music = project.tracks[0]?.channels[0];
		expect(music?.[100]).toBeCloseTo(0.5);
		expect(music?.[1500]).toBeCloseTo(0.5 * 10 ** (-12 / 20));
	});
});
