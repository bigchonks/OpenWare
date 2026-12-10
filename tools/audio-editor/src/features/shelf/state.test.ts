import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Shelf Filter keeps a steady level as a high shelf and lowers it as a low shelf", async () => {
	const tool = createSession();
	addTrack("steady", 8000, [new Float32Array(8000).fill(0.5)]);
	await tool.run("select.all");
	await tool.run("effect.shelf-filter", { filterType: "high-shelf" });
	expect(project.tracks[0]?.channels[0]?.[7999]).toBeCloseTo(0.5, 3);
	await tool.run("effect.shelf-filter");
	expect(project.tracks[0]?.channels[0]?.[7999]).toBeCloseTo(0.5 * 10 ** (-6 / 20), 3);
});
