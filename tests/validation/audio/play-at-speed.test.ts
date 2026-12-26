import { expect, test } from "vitest";
import {
	decoded,
	expectSameAudio,
	exported,
	makeTone,
	openFiles,
	problemAfter,
	random,
	wait,
} from "./support.ts";

test("audio.play-at-speed.double", async () => {
	const tone = makeTone(random("audio.play-at-speed.double"));
	const tool = await openFiles(tone.file);
	// Playback speed is from 0.01 to 3; a speed beyond is refused or brought back into range.
	for (const speed of [0.01, 3]) {
		await tool.run("transport.playback-speed", { speed });
		expect(tool.state().transport.speed, "Playback speed").toBeCloseTo(speed, 3);
	}
	await problemAfter(tool, () => tool.run("transport.playback-speed", { speed: 4 }));
	expect(tool.state().transport.speed, "Playback speed after 4").toBeLessThanOrEqual(3);
	await tool.run("transport.playback-speed", { speed: 2 });
	expect(tool.state().transport.speed, "Playback speed reads 2.00").toBe(2);
	await tool.run("transport.play-at-speed");
	expect(tool.state().transport.state).toBe("playing");
	await wait(tool, 0.25);
	expect(tool.state().transport.state).toBe("playing");
	// Twice as fast, the tone plays in half its length.
	await wait(tool, tone.seconds / 2);
	const within = (0.25 + tone.seconds / 2).toFixed(2);
	expect(tool.state().transport.state, `Stopped. within ${within} s`).toBe("stopped");
	expectSameAudio(await exported(tool), await decoded(tone.file));
});
