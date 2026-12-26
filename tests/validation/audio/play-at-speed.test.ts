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
	const values = random("audio.play-at-speed.double");
	const tone = makeTone(values);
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
	// Play-at-Speed Once stops at the end even while looping is on; a short tone, since it is slow.
	const seconds = 0.3;
	const once = await openFiles(makeTone(values, { seconds }).file);
	await once.run("transport.playback-speed", { speed: 2 });
	await once.run("transport.loop-region", { start: 0, end: seconds });
	expect(once.state().transport.looping, "Enable Looping").toBe(true);
	await once.run("transport.play-at-speed-once");
	expect(once.state().transport.state, "playing once").toBe("playing");
	await wait(once, 0.1 + seconds / 2);
	expect(once.state().transport.state, "played once, with looping on").toBe("stopped");
});
