import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

const twoSeconds = () => {
	const tool = createSession();
	addTrack("tone", 100, [new Float32Array(200)]);
	return tool;
};

test("Play repeats the loop region while looping is on, and plays on once it is off", async () => {
	const tool = twoSeconds();
	await tool.run("transport.loop-region", { start: 1.5, end: 0.5 });
	await tool.run("transport.play");
	await tool.run("transport.wait", { seconds: 1.75 });
	expect(tool.state().transport).toMatchObject({ state: "playing", position: 1.25, looping: true });
	await tool.run("transport.looping");
	await tool.run("transport.wait", { seconds: 1 });
	expect(tool.state().transport).toMatchObject({
		state: "stopped",
		loop: { start: 0.5, end: 1.5 },
	});
});

test("Set Loop In and Out move the edges to the cursor, and Clear Loop removes the region", async () => {
	const tool = twoSeconds();
	await tool.run("select.time", { start: 0.25, end: 0.75, tracks: [0] });
	await tool.run("transport.loop-to-selection");
	await tool.run("select.time", { start: 1, end: 1, tracks: [0] });
	await tool.run("transport.loop-out");
	expect(tool.state().transport.loop).toEqual({ start: 0.25, end: 1 });
	await tool.run("transport.loop-in");
	expect(tool.state().transport.loop).toEqual({ start: 1, end: 1 });
	await tool.run("transport.clear-loop");
	expect(tool.state().transport).toMatchObject({ looping: false, loop: null });
});
