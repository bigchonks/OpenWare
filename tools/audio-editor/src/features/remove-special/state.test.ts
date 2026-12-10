import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

/** A session holding one track of a second, with 0.2 to 0.6 s selected on it. */
async function selected() {
	const tool = createSession();
	addTrack("tone", 10, [Float32Array.from({ length: 10 }, () => 0.5)]);
	await tool.run("select.time", { start: 0.2, end: 0.6, tracks: [0] });
	return tool;
}

const spans = () => project.tracks[0]?.clips.map(({ start, end }) => [start, end]);

describe("Remove Special", () => {
	it("deletes leaving a gap, splitting the clip around it", async () => {
		const tool = await selected();
		await tool.run("edit.delete-leave-gap");
		expect(spans()).toEqual([
			[0, 0.2],
			[0.6, 1],
		]);
	});

	it("trims the audio outside the selection, keeping what is left in place", async () => {
		const tool = await selected();
		await tool.run("edit.trim");
		expect(spans()).toEqual([[0.2, 0.6]]);
	});
});
