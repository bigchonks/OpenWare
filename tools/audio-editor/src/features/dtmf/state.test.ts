import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { project } from "../../model/project.ts";

test("DTMF Tones gives each key a slot of tone then silence, the last ending with its tone", async () => {
	const tool = createSession();
	await tool.run("generate.dtmf-tones", { dtmfSequence: "1 x", dutyCycle: 50, duration: 0.03 });
	const samples = project.tracks[0]?.channels[0] ?? new Float32Array();
	const loud = (from: number, to: number) =>
		samples.subarray(from, to).some((s) => Math.abs(s) > 0.1);
	// Key 1, a space that dials nothing, and x as on a keypad (9): a slot of 0.02 s each, half of it tone.
	expect([loud(0, 441), loud(441, 882), loud(882, 1323)].join()).toBe("true,false,true");
	expect(Math.max(...samples)).toBeLessThanOrEqual(0.8);
});
