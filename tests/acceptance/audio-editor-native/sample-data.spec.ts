import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import {
	button,
	choose,
	chooseFiles,
	dialog,
	expect,
	expectNear,
	exportAudio,
	importEach,
	savedThroughDialog,
	selectAll,
	setControls,
	TOLERANCE,
	test,
	text,
	trackNames,
} from "./support.ts";

test("audio.sample-data.export", async ({ app }) => {
	await importEach(app, "ramp.wav");
	await selectAll(app);
	await choose(app, "Tools", "Sample Data Export");
	const window = dialog(app, "Sample Data Export");
	await window.waitFor("visible");
	await setControls(window, {
		"Limit output to first": 3,
		"Measurement scale": "Linear",
		"Index (text files only)": "None",
		"Include header information": "None",
	});
	const file = await savedThroughDialog(app, "ramp.txt", () => button(window, "Apply").click());
	const lines = text(file)
		.split(/\r?\n/)
		.filter((line) => line.trim() !== "");
	expect(lines).toHaveLength(3);
	const values = lines.map(Number);
	const first = values[0] ?? Number.NaN;
	expectNear(first, -0.5, 1e-6, "the first value");
	for (let i = 1; i < values.length; i++) {
		const value = values[i] ?? Number.NaN;
		expectNear(value, first, 0.0001, `line ${i + 1}`);
		expect(value, `line ${i + 1} is not lower than the line before`).toBeGreaterThanOrEqual(
			values[i - 1] ?? Number.NaN,
		);
	}
});

test("audio.sample-data.import", async ({ app }) => {
	await choose(app, "Tools", "Sample Data Import");
	await chooseFiles(app, ["samples.txt"]);
	const window = dialog(app, "Sample Data Import");
	await button(window, "Apply").click();
	await window.waitFor("hidden");
	await expect.poll(async () => (await trackNames(app)).length).toBe(1);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 0.01, TOLERANCE.length, "length");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});
