import { rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { AudioMeasureRmsResult } from "../../../packages/tool-sdk/src/headless/index.ts";
import { decoded, expectNear, makeTone, openFiles, random, selectAll } from "./support.ts";

test("audio.measure-rms.tone", async () => {
	const tone = makeTone(random("audio.measure-rms.tone"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	const result = (await tool.run("analyze.measure-rms")) as AudioMeasureRmsResult;
	const rms = rmsDb(await decoded(tone.file));
	expect(result.rms).toHaveLength(1);
	expectNear(result.rms[0] ?? Number.NaN, rms, 0.05, "RMS");
	const message = (result.message ?? "").replaceAll("−", "-");
	const level = /Mono\s+(-?\d+(?:\.\d+)?)\s*dB/.exec(message);
	expect(level, `the message reads Mono and a level in dB: ${message}`).not.toBeNull();
	expectNear(Number(level?.[1]), rms, 0.05, "the level the message reads");
});
