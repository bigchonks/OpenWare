import { expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

it("scrubs backward while U is held, and waits where the Scrub ruler's pointer stops until Stop", async () => {
	const tool = createSession();
	addTrack("quiet", 10, [new Float32Array(50)]);
	await tool.run("select.time", { start: 3, end: 3, tracks: [0] });
	await tool.run("transport.scrub-backwards", { held: true });
	await tool.run("transport.wait", { seconds: 1 });
	expect(tool.state().transport).toMatchObject({ state: "playing", position: 2 });
	await tool.run("transport.scrub-backwards", { held: false });
	expect(tool.state().transport).toMatchObject({ state: "stopped", position: 3 });
	await tool.run("transport.scrub-to", { time: 4 });
	await tool.run("transport.scrub-to", { time: 1 });
	await tool.run("transport.wait", { seconds: 1 });
	expect(tool.state().transport).toMatchObject({ state: "playing", position: 1 });
	await tool.run("transport.stop");
	expect(tool.state().transport.state).toBe("stopped");
});
