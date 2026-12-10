import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { effectFor, effectSettings } from "../../model/effect.ts";
import { addTrack, project } from "../../model/project.ts";

test("Sliding Stretch speeds the selection up gradually, keeping its pitch", async () => {
	const tool = createSession();
	addTrack("sine", 8000, [Float32Array.from({ length: 16000 }, (_, i) => Math.sin(i / 6.366))]);
	await tool.run("select.all");
	await tool.run("effect.sliding-stretch", { finalTempoChange: 100 });
	// From normal speed to twice it, two seconds play in 2 ln 2 seconds.
	const { end } = tool.state().selection;
	expect(end).toBeCloseTo(2 * Math.LN2, 1);
	const samples = project.tracks[0]?.channels[0]?.subarray(0, end * 8000) ?? new Float32Array();
	const middle = samples.slice(samples.length / 4, (3 * samples.length) / 4);
	const crossings = middle.filter(
		(x, i) => i > 0 && Math.sign(x) !== Math.sign(middle[i - 1] ?? 0),
	);
	expect(crossings.length / 2 / (middle.length / 8000)).toBeCloseTo(200, -1);
});
test("Sliding Stretch keeps each pitch shift in semitones in step with its percent", () => {
	const effect = effectFor("effect.sliding-stretch");
	const settings = effectSettings(effect, { initialPitchShiftPercent: 100, finalPitchShift: -12 });
	expect(settings.initialPitchShift).toBeCloseTo(12, 6);
	expect(settings.finalPitchShiftPercent).toBeCloseTo(-50, 6);
});
