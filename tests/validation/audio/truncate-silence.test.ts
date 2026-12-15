import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { test } from "vitest";
import {
	db,
	expectNear,
	exported,
	makeGap,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.truncate-silence.default", async () => {
	const gap = makeGap(random("audio.truncate-silence.default"));
	const tool = await openFiles(gap.file);
	await selectAll(tool);
	await tool.run("effect.truncate-silence");
	const audio = await exported(tool);
	// The silence is truncated to 0.5 s.
	const length = gap.ends + 0.5 + (gap.seconds - gap.resumes);
	expectNear(lengthSeconds(audio), length, TOLERANCE.length, "length");
	expectNear(peakDb(audio), db(gap.amplitude), TOLERANCE.level, "peak");
});

test("audio.truncate-silence.compress", async () => {
	const gap = makeGap(random("audio.truncate-silence.compress"));
	const tool = await openFiles(gap.file);
	await selectAll(tool);
	await tool.run("effect.truncate-silence", { action: "compress", compressTo: 50 });
	const audio = await exported(tool);
	// The silence keeps 0.5 s and half of the rest.
	const silence = gap.resumes - gap.ends;
	const length = gap.ends + 0.5 + (silence - 0.5) / 2 + (gap.seconds - gap.resumes);
	expectNear(lengthSeconds(audio), length, length * TOLERANCE.aboutLength, "length");
});
