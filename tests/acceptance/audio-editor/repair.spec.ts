import { expect, test } from "@openware/e2e";
import { type Audio, peakDb, sameSamples } from "@openware/e2e/audio";
import {
	button,
	choose,
	dialog,
	expectNear,
	exportAudio,
	fixtureAudio,
	openWith,
	selectTime,
	TOLERANCE,
} from "./support.ts";

const REPAIR: [string, ...string[]] = ["Effect", "Noise Removal and Repair", "Repair"];

const samples = (audio: Audio): Float32Array => audio.channels[0] ?? new Float32Array();

test("audio.repair.click", async ({ page }) => {
	const tool = await openWith(page, "clicks.wav");
	await selectTime(page, tool, { track: "clicks", start: 0.2499, end: 0.2501 });
	await choose(tool, ...REPAIR);
	const audio = await exportAudio(page, tool);
	expect(peakDb(audio, { start: 0.2495, end: 0.2505 })).toBeLessThan(20 * Math.log10(0.55));
	expectNear(peakDb(audio, { start: 0.499, end: 0.501 }), 0, TOLERANCE.level, "click at 0.5 s");
	expectNear(peakDb(audio, { start: 0.749, end: 0.751 }), 0, TOLERANCE.level, "click at 0.75 s");
});

test("audio.repair.too-long", async ({ page }) => {
	const tool = await openWith(page, "clicks.wav");
	await selectTime(page, tool, { track: "clicks", start: 0.2, end: 0.3 });
	await choose(tool, ...REPAIR);
	const message = dialog(tool, "Repair");
	await expect(message).toContainText("128");
	await button(message, "OK").click();
	await expect(message).toBeHidden();
	const audio = await exportAudio(page, tool);
	expect(sameSamples(samples(audio), samples(await fixtureAudio("clicks.wav")))).toBe(true);
});
