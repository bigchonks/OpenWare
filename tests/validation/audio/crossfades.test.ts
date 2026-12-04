import { peakDb, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	expectNear,
	exported,
	openEditor,
	select,
	setCursor,
	TOLERANCE,
} from "./support.ts";

test("audio.crossfades.clips", async () => {
	const tool = await openEditor("tone.wav");
	await setCursor(tool, 0.5);
	await tool.run("clip.split");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.500 s", "tone, 0.500 to 1.000 s"]);
	await select(tool, 0.4, 0.6);
	await tool.run("effect.crossfade-clips");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
	const audio = await exported(tool);
	expectNear(peakDb(audio, { start: 0, end: 0.3 }), -6.02, TOLERANCE.level, "peak of 0 to 0.3 s");
	expectNear(peakDb(audio, { start: 0.7, end: 1 }), -6.02, TOLERANCE.level, "peak of 0.7 to 1 s");
});

test("audio.crossfades.tracks", async () => {
	const tool = await openEditor("tone.wav", "tone.wav");
	await select(tool, 0, 1, [0, 1]);
	await tool.run("effect.crossfade-tracks", { fadeType: "constant-gain" });
	const both = await exported(tool);
	for (let tenth = 0; tenth < 10; tenth++) {
		const span = { start: tenth / 10, end: (tenth + 1) / 10 };
		expectNear(
			peakDb(both, span),
			-6.02,
			TOLERANCE.level,
			`peak of ${span.start} to ${span.end} s`,
		);
	}
	await tool.run("track.mute", { track: 1, on: true });
	const first = await exported(tool);
	expect(rmsDb(first, "first 10 %") - rmsDb(first, "last 10 %"), "fall").toBeGreaterThanOrEqual(15);
});
