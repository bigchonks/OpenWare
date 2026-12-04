import { expect, test } from "@openware/e2e";
import { choose, dialog, expectNear, openWith, selectAll } from "./support.ts";

test("audio.measure-rms.tone", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await choose(tool, "Analyze", "Measure RMS");
	const message = dialog(tool, "Measure RMS");
	await expect(message).toContainText(/Mono\s+[-−]?\d/);
	const text = ((await message.textContent()) ?? "").replaceAll("−", "-");
	const level = /Mono\s+(-?\d+(?:\.\d+)?)\s*dB/.exec(text);
	expect(level, `the message reads Mono and a level in dB: ${text}`).not.toBeNull();
	expectNear(Number(level?.[1]), -9.03, 0.05, "the RMS level");
});
