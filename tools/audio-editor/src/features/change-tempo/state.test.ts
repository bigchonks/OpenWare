import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

/** A 220 Hz sine of one second at 8000 Hz. */
const sine = () =>
	Float32Array.from({ length: 8000 }, (_, i) => Math.sin((2 * Math.PI * 220 * i) / 8000));
/** The frequency the zero crossings of the middle half of `samples` at 8000 Hz give. */
function crossings(samples: Float32Array): number {
	const middle = samples.subarray(samples.length / 4, (samples.length * 3) / 4);
	const count = middle.filter(
		(sample, i) => i > 0 && Math.sign(sample) !== Math.sign(middle[i - 1] ?? 0),
	).length;
	return count / 2 / (middle.length / 8000);
}

test("Change Tempo halves the length at 100 % keeping the pitch, and follows a change of tempo", async () => {
	const tool = createSession();
	addTrack("sine", 8000, [sine()]);
	await tool.run("select.all");
	const settings = await tool.run("effect.settings", {
		effect: "effect.change-tempo",
		settings: { beatsPerMinuteTo: 60 },
	});
	expect(settings).toMatchObject({ percentChange: -50, beatsPerMinuteFrom: 120, lengthTo: 2 });
	await tool.run("effect.change-tempo", { percentChange: 100 });
	expect(tool.state().selection).toMatchObject({ start: 0, end: 0.5 });
	const samples = project.tracks[0]?.channels[0]?.subarray(0, 4000) ?? new Float32Array();
	expect(Math.abs(crossings(samples) - 220)).toBeLessThan(2.2);
});
