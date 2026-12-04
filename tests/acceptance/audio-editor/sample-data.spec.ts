import { expect, test } from "@openware/e2e";
import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import {
	button,
	choose,
	chooseFilesFromMenu,
	dialog,
	expectNear,
	exportAudio,
	openEditor,
	openWith,
	savedAfter,
	selectAll,
	setControls,
	TOLERANCE,
	text,
	trackNames,
} from "./support.ts";

/** One sample period at 44,100 Hz, the step between the ramp's values. */
const RAMP_STEP = 1 / 44100;
/** One step of a 16-bit sample, the precision ramp.wav's values are stored at. */
const SAMPLE_STEP = 1 / 32768;

test("audio.sample-data.export", async ({ page }) => {
	const tool = await openWith(page, "ramp.wav");
	await selectAll(tool);
	await choose(tool, "Tools", "Sample Data Export");
	const window = dialog(tool, "Sample Data Export");
	await expect(window).toBeVisible();
	await setControls(window, {
		"Limit output to first": 3,
		"Measurement scale": "Linear",
		"Index (text files only)": "None",
		"Include header information": "None",
	});
	const file = await savedAfter(page, () => button(window, "Apply").click());
	const lines = text(file)
		.split(/\r?\n/)
		.filter((line) => line.trim() !== "");
	expect(lines).toHaveLength(3);
	const values = lines.map(Number);
	expectNear(values[0] ?? Number.NaN, -0.5, 1e-6, "the first value");
	for (let i = 1; i < values.length; i++) {
		const step = (values[i] ?? Number.NaN) - (values[i - 1] ?? Number.NaN);
		expectNear(step, RAMP_STEP, SAMPLE_STEP, `the step to line ${i + 1}`);
	}
});

test("audio.sample-data.import", async ({ page }) => {
	const tool = await openEditor(page);
	await chooseFilesFromMenu(page, tool, ["samples.txt"], ["Tools", "Sample Data Import"]);
	const window = dialog(tool, "Sample Data Import");
	await button(window, "Apply").click();
	await expect(window).toBeHidden();
	await expect.poll(async () => (await trackNames(tool)).length).toBe(1);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 0.01, TOLERANCE.length, "length");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});
