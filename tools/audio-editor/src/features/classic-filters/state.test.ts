import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

/** The change in dB a sine at `hz` goes through in the filter that `settings` describe, at 16,000 Hz. */
async function change(hz: number, settings: Record<string, unknown>): Promise<number> {
	const tool = createSession();
	const sine = Float32Array.from({ length: 16000 }, (_, i) =>
		Math.sin((2 * Math.PI * hz * i) / 16000),
	);
	addTrack("sine", 16000, [sine]);
	await tool.run("select.all");
	await tool.run("effect.classic-filters", { cutoff: 1000, ...settings });
	const tail = (project.tracks[0]?.channels[0] ?? new Float32Array()).slice(8000);
	// A sine of amplitude 1 has a mean square of 1/2.
	return (
		10 * Math.log10((2 * tail.reduce((sum, sample) => sum + sample * sample, 0)) / tail.length)
	);
}
test("Classic Filters pass below a lowpass cutoff and cut above it, more steeply with the order", async () => {
	expect(await change(100, { order: 4 })).toBeCloseTo(0, 1);
	expect(await change(1000, { order: 4 })).toBeCloseTo(-3, 0);
	expect(await change(4000, { order: 4 })).toBeLessThan(-45);
	expect(await change(4000, { order: 1 })).toBeGreaterThan(-15);
});
test("Chebyshev highpass filters keep the ripple in the passband and the attenuation in the stopband", async () => {
	const one = { filterType: "chebyshev-type-i", subtype: "highpass", order: 5, passbandRipple: 1 };
	expect(await change(4000, one)).toBeGreaterThan(-1.1);
	expect(await change(250, one)).toBeLessThan(-40);
	const two = { ...one, filterType: "chebyshev-type-ii", minimumStopbandAttenuation: 30 };
	expect(await change(500, two)).toBeLessThan(-29);
	expect(await change(6000, two)).toBeCloseTo(0, 0);
});
