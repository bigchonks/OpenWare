import { rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	expectNear,
	exported,
	makeTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

/**
 * How far a linear fade lowers a tenth's RMS, in dB: at the quiet end the gain's mean square over
 * the tenth is 0.1² / 3, at the full end (1 - 0.9³) / 0.3.
 */
const QUIET_TENTH = 10 * Math.log10(0.01 / 3);
const FULL_TENTH = 10 * Math.log10((1 - 0.9 ** 3) / 0.3);

test("audio.fades.in", async () => {
	const tone = makeTone(random("audio.fades.in"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.fade-in");
	const audio = await exported(tool);
	expect(audio.channels[0]?.[0], "first sample").toBe(0);
	const rms = db(tone.amplitude / Math.SQRT2);
	expectNear(rmsDb(audio, "first 10 %"), rms + QUIET_TENTH, TOLERANCE.aboutLevel, "first 10 % RMS");
	expectNear(rmsDb(audio, "last 10 %"), rms + FULL_TENTH, TOLERANCE.aboutLevel, "last 10 % RMS");
});

test("audio.fades.out", async () => {
	const tone = makeTone(random("audio.fades.out"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.fade-out");
	const audio = await exported(tool);
	const rms = db(tone.amplitude / Math.SQRT2);
	expectNear(rmsDb(audio, "first 10 %"), rms + FULL_TENTH, TOLERANCE.aboutLevel, "first 10 % RMS");
	expectNear(rmsDb(audio, "last 10 %"), rms + QUIET_TENTH, TOLERANCE.aboutLevel, "last 10 % RMS");
	expectNear(audio.channels[0]?.at(-1) ?? 1, 0, 0.001, "last sample");
});
