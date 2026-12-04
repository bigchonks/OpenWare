import { expect, test } from "@openware/e2e";
import {
	audioPosition,
	choose,
	focusTool,
	openWith,
	pointAt,
	setCursor,
	visibleRange,
	waveform,
} from "./support.ts";

test("audio.scrub.keys", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await setCursor(page, tool, { track: "gap", at: 1 });
	await focusTool(tool);
	await page.keyboard.down("i");
	await page.waitForTimeout(500);
	const held = await audioPosition(tool);
	await page.keyboard.up("i");
	expect(held, "the audio position while I was held").toBeGreaterThan(1.2);
	let last = Number.NaN;
	await expect
		.poll(
			async () => {
				const now = await audioPosition(tool);
				const still = now === last;
				last = now;
				return still;
			},
			{ intervals: [250], message: "the audio position stops moving" },
		)
		.toBe(true);
	expect(last, "the audio position after release").toBeLessThan(held + 0.1);
});

test("audio.scrub.ruler", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	const ruler = tool.getByRole("region", { name: "Scrub ruler", exact: true });
	await expect(ruler).toBeHidden();
	await choose(tool, "Transport", "Scrubbing", "Scrub Ruler");
	await expect(ruler).toBeVisible();
	const box = await ruler.boundingBox();
	if (box === null) throw new Error("the Scrub ruler is not visible");
	const y = box.y + box.height / 2;
	const from = await pointAt(tool, waveform(tool, "gap"), 1);
	const to = await pointAt(tool, waveform(tool, "gap"), 2);
	await page.mouse.click(from.x, y);
	await page.mouse.move(to.x, y, { steps: 12 });
	const [start, end] = await visibleRange(tool);
	await expect
		.poll(async () => Math.abs((await audioPosition(tool)) - 2), {
			message: "distance of the audio position from 2.0 s",
		})
		.toBeLessThanOrEqual((end - start) / 100);
});
