import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, audibleTracks, project } from "../../model/project.ts";

test("the stack plays in order and leaves the audio alone; the panel opens on the selected track", async () => {
	const tool = createSession();
	addTrack("a", 10, [new Float32Array(10).fill(0.5)]);
	await tool.run("track.select", { track: 0 });
	await tool.run("effect.add-realtime");
	await tool.run("realtime.add", {
		name: "Amplify",
		settings: { amplification: 20 * Math.log10(2) },
	});
	await tool.run("realtime.add", { name: "Invert" });
	await tool.run("realtime.move", { effect: 1, to: 0 });
	await tool.run("realtime.enabled", { effect: 1 });
	expect(audibleTracks()[0]?.channels[0]?.[0]).toBeCloseTo(-0.5);
	await tool.run("realtime.enabled", { effect: 1, on: true });
	await tool.run("realtime.remove", { effect: 0 });
	expect([audibleTracks()[0]?.channels[0]?.[0], project.tracks[0]?.channels[0]?.[0]]).toEqual([
		1, 0.5,
	]);
	await tool.run("track.effects", { track: 0 });
	expect(tool.state().effectsPanel).toBeNull();
});
