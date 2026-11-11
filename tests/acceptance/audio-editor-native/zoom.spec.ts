import {
	type App,
	expect,
	expectNear,
	expectVisibleRange,
	importEach,
	input,
	pointAt,
	press,
	selectTime,
	test,
	track,
	trackButton,
	visibleRange,
	waveform,
} from "./support.ts";

async function height(app: App, name: string): Promise<number> {
	return (await track(app, name).boundingBox()).height;
}

test("audio.zoom.selection", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0.25, end: 0.75 });
	await press(app, "ControlOrMeta+E");
	await expectVisibleRange(app, 0.25, 0.75);
});

test("audio.zoom.in-out", async ({ app }) => {
	await importEach(app, "tone.wav");
	await press(app, "ControlOrMeta+1", "ControlOrMeta+1");
	await expectVisibleRange(app, 0, 0.25);
	await press(app, "ControlOrMeta+3");
	await expectVisibleRange(app, 0, 0.5);
});

test("audio.zoom.fit", async ({ app }) => {
	await importEach(app, "gap.wav");
	await press(app, "ControlOrMeta+1", "ControlOrMeta+1", "ControlOrMeta+1");
	await expectVisibleRange(app, 0, 0.375);
	await press(app, "ControlOrMeta+F");
	await expectVisibleRange(app, 0, 3);
});

test("audio.zoom.wheel", async ({ app }) => {
	await importEach(app, "gap.wav");
	const [start, end] = await visibleRange(app);
	const share = (1.5 - start) / (end - start);
	await input.wheel(await pointAt(app, waveform(app, "gap"), 1.5), -1, ["ControlOrMeta"]);
	await expect
		.poll(async () => {
			const [from, to] = await visibleRange(app);
			return to - from;
		})
		.toBeLessThan(3);
	const [from, to] = await visibleRange(app);
	expect(from).toBeLessThanOrEqual(1.5);
	expect(to).toBeGreaterThanOrEqual(1.5);
	expectNear((1.5 - from) / (to - from), share, 0.01, "position of 1.5 s across the track area");
});

test("audio.zoom.collapse", async ({ app }) => {
	await importEach(app, "tone.wav", "gap.wav");
	const tone = await height(app, "tone");
	const gap = await height(app, "gap");
	await press(app, "ControlOrMeta+Shift+C");
	await expect.poll(() => height(app, "tone")).toBeLessThan(tone);
	await expect.poll(() => height(app, "gap")).toBeLessThan(gap);
	await expect.poll(() => trackButton(app, "tone", "Expand").isVisible()).toBe(true);
	await expect.poll(() => trackButton(app, "gap", "Expand").isVisible()).toBe(true);
	await press(app, "ControlOrMeta+Shift+X");
	await expect.poll(() => trackButton(app, "tone", "Collapse").isVisible()).toBe(true);
	await expect.poll(() => trackButton(app, "gap", "Collapse").isVisible()).toBe(true);
	await expect.poll(() => height(app, "tone")).toBeCloseTo(tone, 0);
	await expect.poll(() => height(app, "gap")).toBeCloseTo(gap, 0);
});
