import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

/** A one-second click at 10 Hz with all of it selected. */
async function click() {
	const tool = createSession();
	addTrack("click", 10, [Float32Array.from({ length: 10 }, (_, i) => (i === 0 ? 1 : 0))]);
	await tool.run("select.all");
	return tool;
}
/** The clip's samples, rounded. */
function clipSamples(): string {
	const end = Math.round((project.tracks[0]?.clips[0]?.end ?? 0) * 10);
	return Array.from(
		project.tracks[0]?.channels[0]?.subarray(0, end) ?? [],
		(x) => Math.round(x * 1000) / 1000,
	).join();
}

test("Delay adds echoes a delay apart, each quieter by the level per echo, and lengthens the selection", async () => {
	const tool = await click();
	await tool.run("effect.delay", {
		delayTime: 0.2,
		numberOfEchoes: 2,
		delayLevelPerEcho: -20 * Math.log10(2),
	});
	expect(clipSamples()).toBe("1,0,0.5,0,0.25,0,0,0,0,0,0,0,0,0");
});

test("Bouncing Ball brings each echo closer, and No keeps the length", async () => {
	const tool = await click();
	await tool.run("effect.delay", {
		delayType: "bouncing-ball",
		delayTime: 0.4,
		numberOfEchoes: 2,
		allowDurationToChange: false,
	});
	expect(clipSamples()).toBe("1,0,0,0,0.501,0,0.251,0,0,0");
});
