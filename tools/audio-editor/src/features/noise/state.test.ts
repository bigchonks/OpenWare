import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { project } from "../../model/project.ts";

test("Noise of each type peaks at its amplitude and is not silent", async () => {
	const tool = createSession();
	for (const noiseType of ["white", "pink", "brownian"]) {
		await tool.run("select.none");
		await tool.run("generate.noise", { noiseType, amplitude: 0.5, duration: 0.1 });
	}
	const peaks = project.tracks.map((track) =>
		(track.channels[0] ?? new Float32Array()).reduce(
			(top, sample) => Math.max(top, Math.abs(sample)),
			0,
		),
	);
	expect(peaks.map((peak) => peak.toFixed(6)).join()).toBe("0.500000,0.500000,0.500000");
	expect(project.tracks.map((track) => track.channels[0]?.length).join()).toBe("4410,4410,4410");
});
