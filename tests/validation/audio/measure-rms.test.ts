import { expect, test } from "vitest";
import type { AudioMeasureRmsResult } from "../../../packages/tool-sdk/src/headless/index.ts";
import { expectNear, openEditor, selectAll } from "./support.ts";

test("audio.measure-rms.tone", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	const result = (await tool.run("analyze.measure-rms")) as AudioMeasureRmsResult;
	expect(result.rms).toHaveLength(1);
	expectNear(result.rms[0] ?? Number.NaN, -9.03, 0.05, "RMS");
	const message = (result.message ?? "").replaceAll("−", "-");
	const level = /Mono\s+(-?\d+(?:\.\d+)?)\s*dB/.exec(message);
	expect(level, `the message reads Mono and a level in dB: ${message}`).not.toBeNull();
	expectNear(Number(level?.[1]), -9.03, 0.05, "the level the message reads");
});
