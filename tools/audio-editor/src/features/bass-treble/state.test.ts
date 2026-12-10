import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Bass and Treble raises a steady level with Bass alone, less while Volume is linked", async () => {
	const tool = createSession();
	addTrack("steady", 8000, [new Float32Array(8000).fill(0.25)]);
	await tool.run("select.all");
	await tool.run("effect.bass-treble", { treble: 6 });
	expect(project.tracks[0]?.channels[0]?.[7999]).toBeCloseTo(0.25, 3);
	await tool.run("effect.bass-treble", { bass: 6, linkVolumeControlToToneControls: true });
	expect(project.tracks[0]?.channels[0]?.[7999]).toBeCloseTo(0.25 * 10 ** (3 / 20), 3);
});
