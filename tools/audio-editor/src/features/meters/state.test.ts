import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, setProject } from "../../model/project.ts";

const RATE = 1000;
function addLevels(level: number, loud = level, channels = 1): void {
	const samples = () => new Float32Array(RATE).map((_, i) => (i < RATE / 2 ? level : loud));
	setProject("rate", RATE);
	addTrack("levels", RATE, Array.from({ length: channels }, samples));
}

test("The Playback meter reads each speaker's peak while playing, and nothing once stopped", async () => {
	const tool = createSession();
	addLevels(0.5);
	expect(tool.state().meters.playback).toEqual([]);
	await tool.run("transport.play");
	await tool.run("transport.wait", { seconds: 0.25 });
	const [left = 0, right = 0] = tool.state().meters.playback;
	expect([left, right].map((level) => Math.round(level * 100) / 100)).toEqual([-6.02, -6.02]);
	await tool.run("transport.stop");
	expect(tool.state().meters.playback).toEqual([]);
});
