import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, select, setCursor, TOLERANCE } from "./support.ts";

test("audio.silence.insert", async () => {
	const tool = await openEditor("tone.wav");
	await setCursor(tool, 0.5);
	await tool.run("generate.silence", { duration: 2 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.5, end: 2.5 }), "0.5 to 2.5 s is silent").toBe(true);
});

test("audio.silence.replace", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.25, 0.75);
	await tool.run("generate.silence");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.25, end: 0.75 }), "0.25 to 0.75 s is silent").toBe(true);
});
