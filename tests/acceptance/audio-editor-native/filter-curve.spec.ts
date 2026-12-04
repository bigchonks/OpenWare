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
	input,
	menuItem,
	selectAll,
	settle,
	test,
} from "./support.ts";

/** The curve's frequency axis: logarithmic from 20 Hz to 20,000 Hz. */
const LOWEST_HZ = 20;
const HIGHEST_HZ = 20_000;

async function openFilterCurve(app: App): Promise<NativeLocator> {
	await choose(app, "Effect", "EQ and Filters", "Filter Curve EQ");
	const window = dialog(app, "Filter Curve EQ");
	await window.waitFor("visible");
	return window;
}

async function apply(window: NativeLocator): Promise<void> {
	await button(window, "Apply").click();
	await window.waitFor("detached");
}

test("audio.filter-curve.preset", async ({ app }) => {
	await importEach(app, "chord.wav");
	await selectAll(app);
	const window = await openFilterCurve(app);
	await button(window, "Presets and settings").click();
	await menuItem(app, "Factory Presets").click();
	await menuItem(app, "Telephone").click();
	await settle();
	await apply(window);
	const audio = await exportAudio(app);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(100)).toBeLessThanOrEqual(-10);
	expect(change(5000)).toBeLessThanOrEqual(-10);
});

test("audio.filter-curve.point", async ({ app }) => {
	await importEach(app, "chord.wav");
	await selectAll(app);
	const window = await openFilterCurve(app);
	await button(window, "Flatten").click();
	await settle();
	const box = await window.getByRole("group", { name: "Filter curve" }).boundingBox();
	const top = await window.getByRole("slider", { name: "+ dB" }).value();
	const bottom = await window.getByRole("slider", { name: "- dB" }).value();
	const x = (hz: number) =>
		box.x + (box.width * Math.log(hz / LOWEST_HZ)) / Math.log(HIGHEST_HZ / LOWEST_HZ);
	const y = (db: number) => box.y + (box.height * (top - db)) / (top - bottom);
	await input.click({ x: x(1000), y: y(0) });
	await settle();
	await input.drag({ x: x(100), y: y(0) }, { x: x(100), y: y(-20) });
	await settle();
	await apply(window);
	const audio = await exportAudio(app);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(100)).toBeLessThanOrEqual(-10);
	expect(Math.abs(change(5000))).toBeLessThan(2);
});
