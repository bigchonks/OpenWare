import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

const rmsDb = () => {
	const samples = project.tracks[0]?.channels[0] ?? new Float32Array();
	return 10 * Math.log10(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
};
test("Loudness Normalization brings a track to the target RMS level, or to a loudness in LUFS, counting mono as dual-mono", async () => {
	const tool = createSession();
	const sine = Float32Array.from({ length: 48000 }, (_, i) => 0.5 * Math.sin((Math.PI * i) / 24));
	addTrack("sine", 48000, [sine]);
	await tool.run("select.all");
	await tool.run("effect.loudness-normalization", { normalize: "rms", target: -20 });
	expect(rmsDb()).toBeCloseTo(-20, 4);
	// K-weighting raises 1 kHz by about the 0.691 dB the loudness takes off, so its RMS level reads as its loudness.
	await tool.run("effect.loudness-normalization", { target: -23, treatMonoAsDualMono: false });
	expect(rmsDb()).toBeCloseTo(-23, 0);
	await tool.run("effect.loudness-normalization", { target: -23 });
	expect(rmsDb()).toBeCloseTo(-26, 0);
});
