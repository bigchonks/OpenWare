import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
	audioPosition,
	choose,
	expect,
	focusTool,
	importEach,
	input,
	pointAt,
	setCursor,
	settle,
	test,
	visibleRange,
	waveform,
} from "./support.ts";

const run = promisify(execFile);

interface Point {
	x: number;
	y: number;
}

/** Moves the pointer from `from` to `to` in steps with no button held, as moving the mouse does. */
async function movePointer(from: Point, to: Point, steps = 12): Promise<void> {
	for (let step = 1; step <= steps; step++) {
		const x = from.x + ((to.x - from.x) * step) / steps;
		const y = from.y + ((to.y - from.y) * step) / steps;
		await run("xdotool", ["mousemove", "--sync", String(Math.round(x)), String(Math.round(y))]);
	}
}

test("audio.scrub.keys", async ({ app }) => {
	await importEach(app, "gap.wav");
	await setCursor(app, { track: "gap", at: 1 });
	await focusTool(app);
	await input.keyDown("i");
	await settle(500);
	const held = await audioPosition(app);
	await input.keyUp("i");
	expect(held, "the audio position while I was held").toBeGreaterThan(1.2);
	let last = Number.NaN;
	await expect
		.poll(
			async () => {
				const now = await audioPosition(app);
				const still = now === last;
				last = now;
				return still;
			},
			{ intervals: [250], message: "the audio position stops moving" },
		)
		.toBe(true);
	expect(last, "the audio position after release").toBeLessThan(held + 0.1);
});

test("audio.scrub.ruler", async ({ app }) => {
	await importEach(app, "gap.wav");
	const ruler = app.getByRole("region", { name: "Scrub ruler" });
	await expect.poll(() => ruler.isVisible()).toBe(false);
	await choose(app, "Transport", "Scrubbing", "Scrub Ruler");
	await expect.poll(() => ruler.isVisible()).toBe(true);
	const box = await ruler.boundingBox();
	const y = box.y + box.height / 2;
	const from = { x: (await pointAt(app, waveform(app, "gap"), 1)).x, y };
	const to = { x: (await pointAt(app, waveform(app, "gap"), 2)).x, y };
	await input.click(from);
	await movePointer(from, to);
	const [start, end] = await visibleRange(app);
	await expect
		.poll(async () => Math.abs((await audioPosition(app)) - 2), {
			message: "distance of the audio position from 2.0 s",
		})
		.toBeLessThanOrEqual((end - start) / 100);
});
