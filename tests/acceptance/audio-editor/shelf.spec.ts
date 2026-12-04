import { expect, test } from "@openware/e2e";
import { componentDb } from "@openware/e2e/audio";
import { applyEffect, exportAudio, fixtureAudio, openWith, selectAll } from "./support.ts";

const SHELF_FILTER: [string, ...string[]] = ["Effect", "EQ and Filters", "Shelf Filter"];

test("audio.shelf.low", async ({ page }) => {
	const tool = await openWith(page, "chord.wav");
	await selectAll(tool);
	await applyEffect(tool, SHELF_FILTER);
	const audio = await exportAudio(page, tool);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(100)).toBeLessThanOrEqual(-5);
	expect(change(100)).toBeGreaterThanOrEqual(-7);
	expect(Math.abs(change(5000))).toBeLessThan(1);
});

test("audio.shelf.high", async ({ page }) => {
	const tool = await openWith(page, "chord.wav");
	await selectAll(tool);
	await applyEffect(tool, SHELF_FILTER, { "Filter type": "High-shelf" });
	const audio = await exportAudio(page, tool);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(5000)).toBeLessThanOrEqual(-5);
	expect(change(5000)).toBeGreaterThanOrEqual(-7);
	expect(Math.abs(change(100))).toBeLessThan(1);
});
