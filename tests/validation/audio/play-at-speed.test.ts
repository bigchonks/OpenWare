import { expect, test } from "vitest";
import { expectSameAudio, exported, fixtureAudio, openEditor, wait } from "./support.ts";

test("audio.play-at-speed.double", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("transport.playback-speed", { speed: 2 });
	expect(tool.state().transport.speed, "Playback speed reads 2.00").toBe(2);
	await tool.run("transport.play-at-speed");
	expect(tool.state().transport.state).toBe("playing");
	await wait(tool, 0.25);
	expect(tool.state().transport.state).toBe("playing");
	await wait(tool, 0.5);
	expect(tool.state().transport.state, "Stopped. within 0.8 s").toBe("stopped");
	expectSameAudio(await exported(tool), await fixtureAudio("tone.wav"));
});
