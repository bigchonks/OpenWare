import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

/** A mono track of 100 samples at 100 Hz: 0.5 for the first half, 0.005 for the second, 40 dB quieter. */
function loudThenQuiet(): void {
	const samples = new Float32Array(100).map((_, i) => (i < 50 ? 0.5 : 0.005));
	addTrack("speech", 100, [samples]);
}

test("Contrast Analysis measures the average RMS of each stretch and passes WCAG 2 at 20 dB or more", async () => {
	const tool = createSession();
	loudThenQuiet();
	const first = await tool.run("analyze.contrast-foreground", { start: 0, end: 0.5 });
	expect(first).toMatchObject({ background: null, difference: null, passes: null });
	const result = await tool.run("analyze.contrast-background", { start: 0.5, end: 1 });
	expect(result).toMatchObject({ passes: true });
	expect((result as { difference: number }).difference).toBeCloseTo(40, 5);
	expect((result as { message: string }).message).toContain("WCAG 2 Pass");
});
