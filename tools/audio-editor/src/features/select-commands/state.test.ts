import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

test("select commands store and retrieve the cursor and extend the selection to every track", async () => {
	const tool = createSession();
	addTrack("a", 10, [new Float32Array(30)]);
	addTrack("b", 10, [new Float32Array(10)]);
	await tool.run("select.time", { start: 0.5, end: 0.5, tracks: [0] });
	await tool.run("select.store-cursor");
	await tool.run("select.cursor-to-track-end");
	expect(tool.state().selection).toMatchObject({ start: 0.5, end: 3 });
	await tool.run("cursor.to-stored");
	await tool.run("select.all-tracks");
	expect(tool.state().selection).toMatchObject({ start: 0.5, end: 0.5 });
	expect(tool.state().tracks.map((track) => track.selected)).toEqual([true, true]);
});
