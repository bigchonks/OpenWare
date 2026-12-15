import { expect, test } from "vitest";
import type { AudioContrastResult } from "../../../packages/tool-sdk/src/headless/index.ts";
import { expectNear, makeNoisy, openFiles, random } from "./support.ts";

test("audio.contrast.measure", async () => {
	const noisy = makeNoisy(random("audio.contrast.measure"));
	const tool = await openFiles(noisy.file);
	await tool.run("analyze.contrast-foreground", { start: 0.6, end: 1.4 });
	const result = (await tool.run("analyze.contrast-background", {
		start: 0,
		end: 0.4,
	})) as AudioContrastResult;
	// The foreground's mean square is the tone's and the noise's together, the background's the noise's.
	const tone = noisy.amplitude ** 2 / 2;
	const expected = 10 * Math.log10((tone + noisy.noise ** 2) / noisy.noise ** 2);
	expectNear(result.difference ?? Number.NaN, expected, 1, "difference (dB)");
	expect(result.passes, "passes WCAG 2").toBe(true);
});
