import { componentDb } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	dialog,
	expect,
	exportAudio,
	fixtureAudio,
	importEach,
	selectAll,
	test,
} from "./support.ts";

/** The values of every slider `sliders` matches, read in one pass over the dialog. */
async function sliderValues(app: App, sliders: NativeLocator): Promise<number[]> {
	return Promise.all((await sliders.all()).map((ref) => app.atspi.value(ref)));
}

/** Opens Graphic EQ and lowers its 100 Hz band to -12 dB with the arrow keys. */
async function openWithBassCut(app: App): Promise<NativeLocator> {
	await choose(app, "Effect", "EQ and Filters", "Graphic EQ");
	const window = dialog(app, "Graphic EQ");
	await window.waitFor("visible");
	const band = window.getByRole("slider", { name: "100 Hz" });
	for (let step = 0; step < 12; step++) await band.press("ArrowDown");
	await expect.poll(() => band.value()).toBe(-12);
	return window;
}

test("audio.graphic-eq.band", async ({ app }) => {
	await importEach(app, "chord.wav");
	await selectAll(app);
	const window = await openWithBassCut(app);
	await button(window, "Apply").click();
	await window.waitFor("detached");
	const audio = await exportAudio(app);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(100)).toBeLessThanOrEqual(-9);
	expect(change(100)).toBeGreaterThanOrEqual(-13);
	expect(Math.abs(change(5000))).toBeLessThan(1);
});

test("audio.graphic-eq.flatten", async ({ app }) => {
	await importEach(app, "chord.wav");
	await selectAll(app);
	const window = await openWithBassCut(app);
	await button(window, "Flatten").click();
	await expect
		.poll(() => sliderValues(app, window.getByRole("slider")))
		.toEqual(new Array(31).fill(0));
	await button(window, "Apply").click();
	await window.waitFor("detached");
	const audio = await exportAudio(app);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(Math.abs(change(100))).toBeLessThan(0.5);
	expect(Math.abs(change(5000))).toBeLessThan(0.5);
});
