import { expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

function session(seconds: number) {
	const tool = createSession();
	addTrack("quiet", 10, [new Float32Array(seconds * 10)]);
	return tool;
}

it("Play Cut Preview plays the 2 s before the selection, then the 1 s after it", async () => {
	const tool = session(6);
	await tool.run("select.time", { start: 3, end: 4, tracks: [0] });
	await tool.run("transport.play-cut-preview");
	expect(tool.state().transport.position).toBe(1);
	await tool.run("transport.wait", { seconds: 2.1 });
	expect(tool.state().transport.position).toBe(4);
	await tool.run("transport.wait", { seconds: 0.5 });
	expect(tool.state().transport.position).toBeCloseTo(4.5);
	await tool.run("transport.wait", { seconds: 0.6 });
	expect(tool.state().transport.state).toBe("stopped");
	expect(tool.state().selection).toMatchObject({ start: 3, end: 4 });
});
