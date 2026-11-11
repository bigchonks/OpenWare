import {
	applyEffect,
	expect,
	expectNear,
	importEach,
	selectAll,
	spans,
	test,
	trackNames,
} from "./support.ts";

test("audio.label-sounds.regions", async ({ app }) => {
	await importEach(app, "pulses.wav");
	await selectAll(app);
	await applyEffect(app, ["Analyze", "Label Sounds"], {
		"Minimum silence duration (seconds)": 0.2,
		"Minimum label interval (seconds)": 0.2,
	});
	await expect.poll(async () => (await trackNames(app)).length).toBe(2);
	const labelTrack = (await trackNames(app)).find((name) => name !== "pulses") ?? "";
	await expect
		.poll(async () => (await spans(app, labelTrack)).map(({ name }) => name))
		.toEqual(["Sound 01", "Sound 02", "Sound 03", "Sound 04"]);
	const labels = await spans(app, labelTrack);
	[0.5, 1.0, 1.5, 2.0].forEach((start, i) => {
		const label = labels[i] ?? { start: Number.NaN, end: Number.NaN };
		expectNear(label.start, start, 0.01, `the start of Sound 0${i + 1}`);
		expectNear(label.end - label.start, 0.1, 0.01, `the length of Sound 0${i + 1}`);
	});
});
