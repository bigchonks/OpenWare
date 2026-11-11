import { button, choose, dialog, expect, importEach, setControls, test } from "./support.ts";

test("audio.contrast.measure", async ({ app }) => {
	await importEach(app, "noisy.wav");
	await choose(app, "Analyze", "Contrast");
	const window = dialog(app, "Contrast Analysis");
	await window.waitFor("visible");
	await setControls(window, {
		"Foreground start": "00:00:00.600",
		"Foreground end": "00:00:01.400",
		"Background start": "00:00:00.000",
		"Background end": "00:00:00.400",
	});
	await button(window, "Measure foreground").click();
	await button(window, "Measure background").click();
	const result = app.getByRole("status", { name: "Contrast result" });
	await expect.poll(() => result.text()).toMatch(/\d+(\.\d+)?\s*dB/);
	const reading = await result.text();
	const difference = Number(/(\d+(?:\.\d+)?)\s*dB/.exec(reading)?.[1]);
	expect(difference).toBeGreaterThanOrEqual(30);
	expect(difference).toBeLessThanOrEqual(32);
	expect(reading).toMatch(/pass/i);
	expect(reading).not.toMatch(/not pass/i);
});
