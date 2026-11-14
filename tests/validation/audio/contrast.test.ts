import { expect, test } from "vitest";
import type { AudioContrastResult } from "../../../packages/tool-sdk/src/headless/index.ts";
import { openEditor } from "./support.ts";

test("audio.contrast.measure", async () => {
	const tool = await openEditor("noisy.wav");
	await tool.run("analyze.contrast-foreground", { start: 0.6, end: 1.4 });
	const result = (await tool.run("analyze.contrast-background", {
		start: 0,
		end: 0.4,
	})) as AudioContrastResult;
	expect(result.difference, "difference (dB)").toBeGreaterThanOrEqual(30);
	expect(result.difference, "difference (dB)").toBeLessThanOrEqual(32);
	expect(result.passes, "passes WCAG 2").toBe(true);
});
