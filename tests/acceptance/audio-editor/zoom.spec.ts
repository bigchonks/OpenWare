import { expect, test } from "@openware/e2e";
import {
	expectNear,
	expectVisibleRange,
	openWith,
	pointAt,
	press,
	selectTime,
	type Tool,
	track,
	trackButton,
	visibleRange,
	waveform,
} from "./support.ts";

async function height(tool: Tool, name: string): Promise<number> {
	return (await track(tool, name).boundingBox())?.height ?? 0;
}

test("audio.zoom.selection", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0.25, end: 0.75 });
	await press(page, tool, "ControlOrMeta+e");
	await expectVisibleRange(tool, 0.25, 0.75);
});

test("audio.zoom.in-out", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await press(page, tool, "ControlOrMeta+1", "ControlOrMeta+1");
	await expectVisibleRange(tool, 0, 0.25);
	await press(page, tool, "ControlOrMeta+3");
	await expectVisibleRange(tool, 0, 0.5);
});

test("audio.zoom.fit", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await press(page, tool, "ControlOrMeta+1", "ControlOrMeta+1", "ControlOrMeta+1");
	await expectVisibleRange(tool, 0, 0.375);
	await press(page, tool, "ControlOrMeta+f");
	await expectVisibleRange(tool, 0, 3);
});

test("audio.zoom.wheel", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	const [start, end] = await visibleRange(tool);
	const share = (1.5 - start) / (end - start);
	const { x, y } = await pointAt(tool, waveform(tool, "gap"), 1.5);
	await page.mouse.move(x, y);
	await page.keyboard.down("ControlOrMeta");
	await page.mouse.wheel(0, -100);
	await page.keyboard.up("ControlOrMeta");
	await expect
		.poll(async () => {
			const [from, to] = await visibleRange(tool);
			return to - from;
		})
		.toBeLessThan(3);
	const [from, to] = await visibleRange(tool);
	expect(from).toBeLessThanOrEqual(1.5);
	expect(to).toBeGreaterThanOrEqual(1.5);
	expectNear((1.5 - from) / (to - from), share, 0.01, "position of 1.5 s across the track area");
});

test("audio.zoom.collapse", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "gap.wav");
	const tone = await height(tool, "tone");
	const gap = await height(tool, "gap");
	await press(page, tool, "ControlOrMeta+Shift+C");
	await expect.poll(() => height(tool, "tone")).toBeLessThan(tone);
	await expect.poll(() => height(tool, "gap")).toBeLessThan(gap);
	await expect(trackButton(tool, "tone", "Expand")).toBeVisible();
	await expect(trackButton(tool, "gap", "Expand")).toBeVisible();
	await press(page, tool, "ControlOrMeta+Shift+X");
	await expect(trackButton(tool, "tone", "Collapse")).toBeVisible();
	await expect(trackButton(tool, "gap", "Collapse")).toBeVisible();
	await expect.poll(() => height(tool, "tone")).toBeCloseTo(tone, 0);
	await expect.poll(() => height(tool, "gap")).toBeCloseTo(gap, 0);
});
