import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { test } from "vitest";
import {
	expectNear,
	exported,
	makeTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

/** The criteria's "within 0.3 dB". */
const WITHIN = 0.3;

test("audio.limiter.ceiling", async () => {
	const values = random("audio.limiter.ceiling");
	// Louder than any threshold drawn.
	const tone = makeTone(values, { amplitude: values.int(350, 600) / 1000 });
	const threshold = values.int(-15, -11);
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.limiter", { threshold, makeUpTarget: threshold });
	const audio = await exported(tool);
	const lastHalf = peakDb(audio, { start: lengthSeconds(audio) - 0.5 });
	expectNear(lastHalf, threshold, WITHIN, "peak of the last half second");
});

test("audio.limiter.make-up", async () => {
	const values = random("audio.limiter.make-up");
	const tone = makeTone(values, { amplitude: values.int(350, 600) / 1000 });
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.limiter", { threshold: -10 });
	const audio = await exported(tool);
	// The limited tone is the one drawn for the run, as long as it.
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expectNear(peakDb(audio), -1, WITHIN, "peak");
});
