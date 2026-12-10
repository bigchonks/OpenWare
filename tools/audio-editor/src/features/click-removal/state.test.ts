import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Click Removal redraws a short loud spike as a line between its neighbours and leaves the sine alone", async () => {
	const tool = createSession();
	const sine = Float32Array.from({ length: 8000 }, (_, i) => 0.5 * Math.sin(i / 12.7));
	const clicked = sine.slice();
	clicked.fill(1, 4000, 4003);
	addTrack("clicks", 8000, [clicked]);
	await tool.run("select.all");
	await tool.run("effect.click-removal", { maxSpikeWidth: 1 });
	expect(project.tracks[0]?.channels[0]?.[4001]).toBe(1);
	await tool.run("effect.click-removal");
	const fixed = project.tracks[0]?.channels[0] ?? new Float32Array();
	expect(Math.max(...fixed)).toBeLessThanOrEqual(0.5);
	expect(fixed.slice(0, 3990)).toEqual(sine.slice(0, 3990));
	expect(Math.abs((fixed[4001] ?? 0) - (sine[4001] ?? 0))).toBeLessThan(0.05);
});
