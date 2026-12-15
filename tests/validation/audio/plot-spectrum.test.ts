import { test } from "vitest";
import { expectNear, makeTone, openFiles, random, selectAll, TOLERANCE, text } from "./support.ts";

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

test("audio.plot-spectrum.export", async () => {
	const tone = makeTone(random("audio.plot-spectrum.export"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	const file = await tool.save({ format: "spectrum", size: 16384 });
	const { frequency } = tone;
	expectNear(
		loudestFrequency(text(file)),
		frequency,
		frequency * TOLERANCE.frequency,
		"loudest frequency",
	);
});
