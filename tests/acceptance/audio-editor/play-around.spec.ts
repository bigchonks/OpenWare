import { expect, test } from "@openware/e2e";
import {
	audioPosition,
	expectNear,
	expectSelection,
	expectStatus,
	focusTool,
	openWith,
	press,
	selectTime,
	statusBar,
	type Tool,
	trackArea,
} from "./support.ts";

// How far a jump timed against the clock while playing may differ from the seek time.
const PLAYBACK_TIMING = 0.1;

/** Reads the audio position until playback stops, keeping the positions read while playing. */
async function positionsUntilStopped(tool: Tool): Promise<number[]> {
	const positions: number[] = [];
	await expect
		.poll(
			async () => {
				const position = await audioPosition(tool);
				const playing = ((await statusBar(tool).textContent()) ?? "").includes("Playing.");
				if (playing) positions.push(position);
				return playing;
			},
			{ intervals: [50], timeout: 10_000, message: "playback stops" },
		)
		.toBe(false);
	return positions;
}

test("audio.play-around.cut-preview", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await selectTime(page, tool, { track: "gap", start: 1, end: 1.5 });
	await focusTool(tool);
	const started = Date.now();
	await page.keyboard.press("c");
	await expectStatus(tool, "Playing.");
	const positions = await positionsUntilStopped(tool);
	const seconds = (Date.now() - started) / 1000;
	expect(
		positions.some((at) => at < 1),
		"played before the selection",
	).toBe(true);
	expect(
		positions.some((at) => at >= 1.5),
		"played after the selection",
	).toBe(true);
	expect(
		positions.filter((at) => at > 1.01 && at < 1.49),
		"positions inside the selection",
	).toEqual([]);
	expect(seconds, "seconds until playback stopped").toBeGreaterThanOrEqual(1.7);
	expect(seconds, "seconds until playback stopped").toBeLessThanOrEqual(2.6);
	await expectSelection(tool, 1, 1.5);
});

test("audio.play-around.seek", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await press(page, tool, "Space");
	await expectStatus(tool, "Playing.");
	await page.waitForTimeout(250);
	const before = await audioPosition(tool);
	const pressed = Date.now();
	await trackArea(tool).press("ArrowRight");
	let jump = 0;
	await expect
		.poll(async () => {
			jump = (await audioPosition(tool)) - before - (Date.now() - pressed) / 1000;
			return jump;
		})
		.toBeGreaterThan(0.5);
	expectNear(jump, 1, PLAYBACK_TIMING, "the jump in seconds");
});
