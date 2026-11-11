import {
	button,
	choose,
	dialog,
	expect,
	expectSpans,
	importEach,
	selectAll,
	setControls,
	test,
	trackNames,
} from "./support.ts";

test("audio.regular-labels.interval", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectAll(app);
	await choose(app, "Tools", "Regular Interval Labels");
	const window = dialog(app, "Regular Interval Labels");
	await window.waitFor("visible");
	await setControls(window, {
		"Create labels based on": "Number and Interval",
		"Number of labels": 3,
		"Label interval (seconds)": 1,
		"Label text": "Beat",
		"Minimum number of digits in label": "2 After Label",
	});
	await button(window, "Apply").click();
	await expect.poll(async () => (await trackNames(app)).length).toBe(2);
	const [labelTrack = ""] = (await trackNames(app)).filter((name) => name !== "gap");
	await expectSpans(app, labelTrack, ["Beat01, 0.000 s", "Beat02, 1.000 s", "Beat03, 2.000 s"]);
});
