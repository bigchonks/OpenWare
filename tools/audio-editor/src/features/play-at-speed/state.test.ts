import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

/** A session holding two seconds of audio, with the Playback speed set to `speed`. */
async function twoSeconds(speed: number) {
	const tool = createSession();
	addTrack("tone", 100, [new Float32Array(200)]);
	await tool.run("transport.playback-speed", { speed });
	return tool;
}
test("Play-at-Speed plays at the Playback speed, kept from 0.01 to 3, and stops while playing", async () => {
	const tool = await twoSeconds(5);
	await tool.run("transport.play-at-speed");
	await tool.run("transport.wait", { seconds: 0.5 });
	expect(tool.state().transport).toMatchObject({ state: "playing", speed: 3 });
	expect(tool.state().transport.position).toBeCloseTo(1.5);
	await tool.run("transport.play-at-speed");
	expect(tool.state().transport.state).toBe("stopped");
});
test("Play-at-Speed Once plays on past the loop region while looping is on", async () => {
	const tool = await twoSeconds(2);
	await tool.run("transport.loop-region", { start: 0.5, end: 1.5 });
	await tool.run("transport.play-at-speed-once");
	await tool.run("transport.wait", { seconds: 0.9 });
	expect(tool.state().transport.position).toBeCloseTo(1.8);
	await tool.run("transport.wait", { seconds: 0.2 });
	expect(tool.state().transport.state).toBe("stopped");
});
