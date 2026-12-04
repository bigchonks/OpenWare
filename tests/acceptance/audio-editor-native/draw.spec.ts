import { clippedSamples, peakDb, sameSamples } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	clickAt,
	dialog,
	expect,
	expectNear,
	expectVisibleRange,
	exportAudio,
	fixtureAudio,
	importEach,
	selectTime,
	TOLERANCE,
	test,
} from "./support.ts";

function drawTool(app: App): NativeLocator {
	return button(app.getByRole("toolbar", { name: "Tools" }), "Draw Tool");
}

test("audio.draw.zoom-message", async ({ app }) => {
	await importEach(app, "tone.wav");
	await drawTool(app).click();
	await clickAt(app, { track: "tone", at: 0.5 });
	const message = dialog(app, "Draw Tool");
	await message.waitFor("visible");
	await expect.poll(() => message.text()).toMatch(/zoom in/i);
	await expect.poll(() => message.text()).toMatch(/sample/i);
	await button(message, "OK").click();
	await message.waitFor("detached");
	const [audio, original] = [await exportAudio(app), await fixtureAudio("tone.wav")];
	expect(
		sameSamples(
			audio.channels[0] ?? new Float32Array(),
			original.channels[0] ?? new Float32Array(),
		),
		"the audio is unchanged",
	).toBe(true);
});

test("audio.draw.sample", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0.5, end: 0.501 });
	await choose(app, "View", "Zoom", "Zoom to Selection");
	await expectVisibleRange(app, 0.5, 0.501, 0.00005);
	await drawTool(app).click();
	await clickAt(app, { track: "tone", at: 0.5005, height: 0 });
	const audio = await exportAudio(app);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "the peak");
	expect(clippedSamples(audio), "samples at full scale").toBe(1);
});
