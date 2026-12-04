import { expect, test } from "@openware/e2e";
import {
	button,
	choose,
	dialog,
	expectNear,
	openWith,
	savedAfter,
	selectAll,
	setControl,
	TOLERANCE,
	text,
} from "./support.ts";

/** The frequency of the highest level in an exported spectrum, one frequency and level pair per line. */
function loudestFrequency(spectrum: string): number {
	let best = { frequency: Number.NaN, level: Number.NEGATIVE_INFINITY };
	for (const line of spectrum.split(/\r?\n/)) {
		const [frequency, level] = line
			.trim()
			.split(/[\s,;]+/)
			.map(Number);
		if (frequency === undefined || level === undefined) continue;
		if (Number.isFinite(frequency) && Number.isFinite(level) && level > best.level)
			best = { frequency, level };
	}
	return best.frequency;
}

test("audio.plot-spectrum.export", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await choose(tool, "Analyze", "Plot Spectrum");
	const window = dialog(tool, "Frequency Analysis");
	await expect(window).toBeVisible();
	await setControl(window, "Size", "16384");
	const file = await savedAfter(page, () => button(window, "Export").click());
	expectNear(loudestFrequency(text(file)), 440, 440 * TOLERANCE.frequency, "loudest frequency");
});
