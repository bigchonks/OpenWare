import { expect, test } from "@openware/e2e";
import { clippedSamples, peakDb, sameSamples } from "@openware/e2e/audio";
import {
	button,
	choose,
	clickAt,
	dialog,
	expectNear,
	expectVisibleRange,
	exportAudio,
	fixtureAudio,
	openWith,
	selectTime,
	TOLERANCE,
	type Tool,
} from "./support.ts";

function drawTool(tool: Tool) {
	return button(tool.getByRole("toolbar", { name: "Tools", exact: true }), "Draw Tool");
}

test("audio.draw.zoom-message", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await drawTool(tool).click();
	await clickAt(page, tool, { track: "tone", at: 0.5 });
	const message = dialog(tool, "Draw Tool");
	await expect(message).toContainText(/zoom in/i);
	await expect(message).toContainText(/sample/i);
	await button(message, "OK").click();
	await expect(message).toBeHidden();
	const [audio, original] = [await exportAudio(page, tool), await fixtureAudio("tone.wav")];
	expect(
		sameSamples(
			audio.channels[0] ?? new Float32Array(),
			original.channels[0] ?? new Float32Array(),
		),
		"the audio is unchanged",
	).toBe(true);
});

test("audio.draw.sample", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0.5, end: 0.501 });
	await choose(tool, "View", "Zoom", "Zoom to Selection");
	await expectVisibleRange(tool, 0.5, 0.501, 0.00005);
	await drawTool(tool).click();
	await clickAt(page, tool, { track: "tone", at: 0.5005, height: 0 });
	const audio = await exportAudio(page, tool);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "the peak");
	expect(clippedSamples(audio), "samples at full scale").toBe(1);
});
