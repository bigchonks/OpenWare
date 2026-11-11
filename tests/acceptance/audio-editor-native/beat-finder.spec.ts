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

test("audio.beat-finder.pulses", async ({ app }) => {
	await importEach(app, "pulses.wav");
	await selectAll(app);
	await applyEffect(app, ["Analyze", "Beat Finder"]);
	await expect
		.poll(async () => (await trackNames(app)).filter((name) => name !== "pulses"))
		.toHaveLength(1);
	const [labelTrack = ""] = (await trackNames(app)).filter((name) => name !== "pulses");
	await expect.poll(async () => (await spans(app, labelTrack)).length).toBe(4);
	const labels = await spans(app, labelTrack);
	expect(labels.map((label) => label.name)).toEqual(["B", "B", "B", "B"]);
	[0.5, 1, 1.5, 2].forEach((time, index) => {
		expectNear(labels[index]?.start ?? Number.NaN, time, 0.02, `label ${index + 1} (s)`);
	});
});
