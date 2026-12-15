import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	exported,
	hundredths,
	makeTone,
	openFiles,
	random,
	select,
	setCursor,
	TOLERANCE,
} from "./support.ts";

test("audio.silence.insert", async () => {
	const values = random("audio.silence.insert");
	const tone = makeTone(values);
	const [at, duration] = [hundredths(values, 0.2, tone.seconds - 0.2), hundredths(values, 1, 2.5)];
	const tool = await openFiles(tone.file);
	await setCursor(tool, at);
	await tool.run("generate.silence", { duration });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds + duration, TOLERANCE.length, "length");
	const end = at + duration;
	expect(isSilent(audio, { start: at, end }), `${at} to ${end} s is silent`).toBe(true);
});

test("audio.silence.replace", async () => {
	const values = random("audio.silence.replace");
	const tone = makeTone(values);
	// tone.wav's 0.25 to 0.75 s, times floating point holds exactly, so that the audio after them
	// goes back to the very sample it came from.
	const [start, end] = [0.25, 0.75];
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("generate.silence");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expect(isSilent(audio, { start, end }), `${start} to ${end} s is silent`).toBe(true);
});
