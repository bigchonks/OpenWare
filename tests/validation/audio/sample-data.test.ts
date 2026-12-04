import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	emptyEditor,
	expectNear,
	exported,
	fixture,
	openEditor,
	selectAll,
	TOLERANCE,
	text,
	trackNames,
} from "./support.ts";

test("audio.sample-data.export", async () => {
	const tool = await openEditor("ramp.wav");
	await selectAll(tool);
	const file = await tool.save({
		format: "sample-data",
		limitOutputToFirst: 3,
		measurementScale: "linear",
		index: "none",
		includeHeaderInformation: "none",
	});
	const values = text(file)
		.split(/\r?\n/)
		.filter((line) => line.trim() !== "")
		.map(Number);
	expect(values).toHaveLength(3);
	expectNear(values[0] ?? Number.NaN, -0.5, 1e-6, "the first value");
	for (const [i, value] of values.entries()) {
		expectNear(value, -0.5, 0.0001, `line ${i + 1}`);
		if (i > 0) expect(value, `line ${i + 1}`).toBeGreaterThanOrEqual(values[i - 1] ?? Number.NaN);
	}
});

test("audio.sample-data.import", async () => {
	const tool = await emptyEditor();
	await tool.run("tools.sample-data-import", { files: [fixture("samples.txt")] });
	expect(trackNames(tool)).toHaveLength(1);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 0.01, TOLERANCE.length, "length");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});
