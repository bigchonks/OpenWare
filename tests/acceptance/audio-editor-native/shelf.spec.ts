import { componentDb } from "@openware/e2e/audio";
import {
	applyEffect,
	expect,
	exportAudio,
	fixtureAudio,
	importEach,
	selectAll,
	test,
} from "./support.ts";

const SHELF_FILTER: [string, ...string[]] = ["Effect", "EQ and Filters", "Shelf Filter"];

test("audio.shelf.low", async ({ app }) => {
	await importEach(app, "chord.wav");
	await selectAll(app);
	await applyEffect(app, SHELF_FILTER);
	const audio = await exportAudio(app);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(100)).toBeLessThanOrEqual(-5);
	expect(change(100)).toBeGreaterThanOrEqual(-7);
	expect(Math.abs(change(5000))).toBeLessThan(1);
});

test("audio.shelf.high", async ({ app }) => {
	await importEach(app, "chord.wav");
	await selectAll(app);
	await applyEffect(app, SHELF_FILTER, { "Filter type": "High-shelf" });
	const audio = await exportAudio(app);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(5000)).toBeLessThanOrEqual(-5);
	expect(change(5000)).toBeGreaterThanOrEqual(-7);
	expect(Math.abs(change(100))).toBeLessThan(1);
});
