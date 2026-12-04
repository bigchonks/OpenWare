import { expect, test } from "@openware/e2e";
import { button, choose, dialog, openWith, setControls } from "./support.ts";

test("audio.contrast.measure", async ({ page }) => {
	const tool = await openWith(page, "noisy.wav");
	await choose(tool, "Analyze", "Contrast");
	const window = dialog(tool, "Contrast Analysis");
	await expect(window).toBeVisible();
	await setControls(window, {
		"Foreground start": "00:00:00.600",
		"Foreground end": "00:00:01.400",
		"Background start": "00:00:00.000",
		"Background end": "00:00:00.400",
	});
	await button(window, "Measure foreground").click();
	await button(window, "Measure background").click();
	const result = tool.getByRole("status", { name: "Contrast result", exact: true });
	await expect(result).toContainText(/\d+(\.\d+)?\s*dB/);
	const difference = Number(/(\d+(?:\.\d+)?)\s*dB/.exec((await result.textContent()) ?? "")?.[1]);
	expect(difference).toBeGreaterThanOrEqual(30);
	expect(difference).toBeLessThanOrEqual(32);
	await expect(result).toContainText(/pass/i);
	await expect(result).not.toContainText(/not pass/i);
});
