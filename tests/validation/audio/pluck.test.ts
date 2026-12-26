import { lengthSeconds, rmsDb, sameSamples, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { emptyEditor, expectNear, exported, hundredths, random, TOLERANCE } from "./support.ts";

test("audio.pluck.middle-c", async () => {
	const duration = hundredths(random("audio.pluck.middle-c"), 0.8, 1.5);
	const tool = await emptyEditor();
	await tool.run("generate.pluck", { duration });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), duration, TOLERANCE.length, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 261.6, 261.6 * TOLERANCE.aboutFrequency, "middle-half frequency");
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %"), "fall").toBeGreaterThanOrEqual(6);

	const other = await emptyEditor();
	await other.run("generate.pluck", { duration, fadeOutType: "gradual" });
	const [abrupt, gradual] = [audio, await exported(other)].map(({ channels }) => channels[0]);
	const same = sameSamples(abrupt ?? new Float32Array(), gradual ?? new Float32Array());
	expect(same, "a gradual fade-out sounds as an abrupt one").toBe(false);
});
