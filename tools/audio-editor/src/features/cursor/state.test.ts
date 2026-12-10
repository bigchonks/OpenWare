import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

/** A session with one track of three seconds and the cursor at `at` on it. */
async function cursorAt(at: number) {
	const tool = createSession();
	addTrack("gap", 10, [new Float32Array(30)]);
	await tool.run("select.time", { start: at, end: at, tracks: [0] });
	return tool;
}

describe("cursor commands", () => {
	it("seek by the short seek period and go to the selected tracks' ends", async () => {
		const tool = await cursorAt(0);
		await tool.run("cursor.seek-forward");
		expect(tool.state().selection).toMatchObject({ start: 1, end: 1 });
		await tool.run("cursor.track-end");
		expect(tool.state().selection).toMatchObject({ start: 3, end: 3 });
		await tool.run("cursor.track-start");
		expect(tool.state().selection).toMatchObject({ start: 0, end: 0 });
	});

	it("collapse a selection to its end on Right", async () => {
		const tool = await cursorAt(1);
		await tool.run("select.time", { end: 2 });
		await tool.run("cursor.right");
		expect(tool.state().selection).toMatchObject({ start: 2, end: 2 });
	});
});
