import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

/** A session with one track peaking at half of full scale, all selected. */
async function halfScale() {
	const tool = createSession();
	addTrack("half", 4, [Float32Array.of(0.5, -0.25, 0.5, 0)]);
	await tool.run("select.all");
	return tool;
}
test("effects open Amplify at the gain that brings the peak to 0 dB, and keep the new peak in step", async () => {
	const tool = await halfScale();
	const opened = (more = {}) => tool.run("effect.settings", { effect: "effect.amplify", ...more });
	expect(await opened()).toMatchObject({ newPeakAmplitude: 0, allowClipping: false });
	const typed = await opened({ settings: { newPeakAmplitude: -6.0206 } });
	expect((typed as { amplification: number }).amplification).toBeCloseTo(0, 3);
	const saved = { effect: "effect.amplify", name: "Quieter", settings: { amplification: -3 } };
	await tool.run("effect.save-preset", saved);
	expect(await opened({ preset: "Quieter" })).toMatchObject({ amplification: -3 });
});
test("effects repeat the last effect with the settings it was given", async () => {
	const tool = await halfScale();
	await tool.run("effect.amplify", { amplification: -6.0206 });
	await tool.run("effect.repeat-last");
	expect(project.tracks[0]?.channels[0]?.[0]).toBeCloseTo(0.125, 4);
	expect(tool.state().lastEffect).toBe("Amplify");
});
