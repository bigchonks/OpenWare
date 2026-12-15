import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	emptyEditor,
	expectNear,
	exported,
	makeRamp,
	openFiles,
	RATE,
	random,
	selectAll,
	TOLERANCE,
	text,
	trackNames,
} from "./support.ts";

test("audio.sample-data.export", async () => {
	const ramp = makeRamp(random("audio.sample-data.export"));
	const tool = await openFiles(ramp.file);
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
	expectNear(values[0] ?? Number.NaN, ramp.low, 1e-6, "the first value");
	for (const [i, value] of values.entries()) {
		expectNear(value, ramp.low, 0.0001, `line ${i + 1}`);
		if (i > 0) expect(value, `line ${i + 1}`).toBeGreaterThanOrEqual(values[i - 1] ?? Number.NaN);
	}
});

test("audio.sample-data.import", async () => {
	const values = random("audio.sample-data.import");
	// samples.txt as it is made: one value a line, here a drawn value on a drawn number of lines.
	const [count, value] = [values.int(300, 900), values.int(300, 600) / 1000];
	const samples = {
		name: "samples.txt",
		bytes: new TextEncoder().encode(`${value}\n`.repeat(count)),
	};
	const tool = await emptyEditor();
	await tool.run("tools.sample-data-import", { files: [samples] });
	expect(trackNames(tool)).toHaveLength(1);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), count / RATE, TOLERANCE.length, "length");
	expectNear(peakDb(audio), db(value), TOLERANCE.level, "peak");
});
