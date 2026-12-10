import { expect, test } from "vitest";
import { cancelProgress, inSteps, progress } from "./progress.ts";

const SHOWN = { title: "Import", message: "Importing song.mp3" };

/** How long an operation runs before its progress dialog opens, in milliseconds. */
const MOMENT_MS = 300;

/** When work first saw its progress dialog, and the share of the work the dialog showed done. */
interface Sighting {
	at: number;
	done: number | undefined;
}

/** Work of `steps` quick steps that returns how many it took. */
function* counting(steps: number): Generator<number, number, void> {
	for (let step = 0; step < steps; step++) yield step / steps;
	return steps;
}

/** Work that runs until its progress dialog shows, however long that takes on a busy machine. */
function* untilShown(): Generator<number, Sighting, void> {
	while (progress() === undefined) yield 0.5;
	return { at: performance.now(), done: progress()?.done };
}

/** Work that takes `ms` milliseconds. */
function* slow(ms: number): Generator<number, string, void> {
	const end = performance.now() + ms;
	while (performance.now() < end) yield 0.5;
	return "done";
}

test("runs the work to its end and resolves to what it returns", async () => {
	expect(await inSteps(counting(10_000), SHOWN)).toBe(10_000);
	expect(progress()).toBeUndefined();
});

test("shows the progress only once the work has taken more than a moment, and closes it at the end", async () => {
	const started = performance.now();
	const sighting = await inSteps(untilShown(), SHOWN);
	expect(sighting).toBeDefined();
	const shownAfter = (sighting?.at ?? started) - started;
	expect(shownAfter).toBeGreaterThan(MOMENT_MS);
	expect(sighting?.done).toBe(0.5);
	expect(progress()).toBeUndefined();
});

test("Cancel stops the work before its next slice and resolves to undefined", async () => {
	const running = inSteps(slow(60_000), SHOWN);
	cancelProgress();
	expect(await running).toBeUndefined();
	expect(progress()).toBeUndefined();
});
