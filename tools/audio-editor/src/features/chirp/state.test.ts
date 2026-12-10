import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { project } from "../../model/project.ts";

test("Chirp sweeps frequency and amplitude in a straight line, or by equal ratios when logarithmic", async () => {
	const tool = createSession();
	const square = {
		waveform: "square",
		frequencyStart: 11025,
		frequencyEnd: 11025,
		duration: 8 / 44100,
	};
	await tool.run("generate.chirp", { ...square, amplitudeStart: 0.8, amplitudeEnd: 0 });
	await tool.run("select.none");
	const ratios = { amplitudeStart: 1, amplitudeEnd: 0.0625, interpolation: "logarithmic" };
	await tool.run("generate.chirp", { ...square, ...ratios, duration: 4 / 44100 });
	const samples = project.tracks.map((track) =>
		Array.from(track.channels[0] ?? [], (sample) => sample.toFixed(3)).join(),
	);
	expect(samples).toEqual([
		"0.800,0.700,-0.600,-0.500,0.400,0.300,-0.200,-0.100",
		"1.000,0.500,-0.250,-0.125",
	]);
});
