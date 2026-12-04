import { expect, test } from "@openware/e2e";
import {
	button,
	choose,
	dialog,
	expectSpans,
	openWith,
	selectAll,
	setControls,
	trackNames,
} from "./support.ts";

test("audio.regular-labels.interval", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await selectAll(tool);
	await choose(tool, "Tools", "Regular Interval Labels");
	const window = dialog(tool, "Regular Interval Labels");
	await expect(window).toBeVisible();
	await setControls(window, {
		"Create labels based on": "Number and Interval",
		"Number of labels": 3,
		"Label interval (seconds)": 1,
		"Label text": "Beat",
		"Minimum number of digits in label": "2 After Label",
	});
	await button(window, "Apply").click();
	await expect.poll(async () => (await trackNames(tool)).length).toBe(2);
	const [labelTrack = ""] = (await trackNames(tool)).filter((name) => name !== "gap");
	await expectSpans(tool, labelTrack, ["Beat01, 0.000 s", "Beat02, 1.000 s", "Beat03, 2.000 s"]);
});
