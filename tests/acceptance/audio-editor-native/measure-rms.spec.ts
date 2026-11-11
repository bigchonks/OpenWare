import { choose, dialog, expect, expectNear, importEach, selectAll, test } from "./support.ts";

test("audio.measure-rms.tone", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await choose(app, "Analyze", "Measure RMS");
	const message = dialog(app, "Measure RMS");
	await message.waitFor("visible");
	await expect.poll(() => message.text()).toMatch(/Mono\s+[-−]?\d/);
	const text = (await message.text()).replaceAll("−", "-");
	const level = /Mono\s+(-?\d+(?:\.\d+)?)\s*dB/.exec(text);
	expect(level, `the message reads Mono and a level in dB: ${text}`).not.toBeNull();
	expectNear(Number(level?.[1]), -9.03, 0.05, "the RMS level");
});
