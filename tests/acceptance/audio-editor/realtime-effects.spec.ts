import { expect, test } from "@openware/e2e";
import { peakDb, sameSamples } from "@openware/e2e/audio";
import type { Locator, Page } from "@playwright/test";
import {
	button,
	dialog,
	drag,
	expectNear,
	exportAudio,
	fixtureAudio,
	menuItem,
	openWith,
	type Setting,
	setControls,
	TOLERANCE,
	type Tool,
	trackButton,
} from "./support.ts";

function effectsPanel(tool: Tool): Locator {
	return tool.getByRole("region", { name: "Realtime effects", exact: true });
}

function effect(tool: Tool, name: string): Locator {
	return effectsPanel(tool).getByRole("group", { name, exact: true });
}

/** Adds an effect to the open panel's stack from Add effect, then sets and applies its settings. */
async function addEffect(
	tool: Tool,
	path: [string, string],
	settings: Record<string, Setting>,
): Promise<void> {
	await button(effectsPanel(tool), "Add effect").click();
	for (const name of path) await menuItem(tool, name).click();
	const window = dialog(tool, path[1]);
	await expect(window).toBeVisible();
	await setControls(window, settings);
	await button(window, "Apply").click();
	await expect(window).toBeHidden();
	await expect(effect(tool, path[1])).toBeVisible();
}

/** Imports tone.wav and puts Amplify at -6 dB in its realtime stack. */
async function toneWithAmplify(page: Page): Promise<Tool> {
	const tool = await openWith(page, "tone.wav");
	await trackButton(tool, "tone", "Effects").click();
	await expect(effectsPanel(tool)).toBeVisible();
	await addEffect(tool, ["Volume and Compression", "Amplify"], { "Amplification (dB)": -6 });
	return tool;
}

async function centre(locator: Locator, height = 0.5): Promise<{ x: number; y: number }> {
	const box = await locator.boundingBox();
	if (box === null) throw new Error("the effect is not visible");
	return { x: box.x + box.width / 2, y: box.y + box.height * height };
}

test("audio.realtime-effects.amplify", async ({ page }) => {
	const tool = await toneWithAmplify(page);
	expectNear(peakDb(await exportAudio(page, tool)), -12.04, TOLERANCE.level, "the peak");
	const enable = button(effectsPanel(tool), "Enable effects");
	await enable.click();
	await expect(enable).toHaveAttribute("aria-pressed", "false");
	const [audio, original] = [await exportAudio(page, tool), await fixtureAudio("tone.wav")];
	expect(
		sameSamples(
			audio.channels[0] ?? new Float32Array(),
			original.channels[0] ?? new Float32Array(),
		),
		"the export with the stack off matches tone.wav",
	).toBe(true);
});

test("audio.realtime-effects.bypass", async ({ page }) => {
	const tool = await toneWithAmplify(page);
	const enabled = button(effect(tool, "Amplify"), "Enabled");
	await enabled.click();
	await expect(enabled).toHaveAttribute("aria-pressed", "false");
	expectNear(peakDb(await exportAudio(page, tool)), -6.02, TOLERANCE.level, "the peak");
});

test("audio.realtime-effects.order", async ({ page }) => {
	const tool = await toneWithAmplify(page);
	await addEffect(tool, ["Volume and Compression", "Limiter"], {
		"Threshold (dB)": -20,
		"Make-up target (dB)": -20,
	});
	const [limiter, amplify] = [effect(tool, "Limiter"), effect(tool, "Amplify")];
	await drag(page, await centre(limiter), await centre(amplify, 0.2));
	await expect
		.poll(async () => (await centre(limiter)).y < (await centre(amplify)).y, {
			message: "Limiter sits above Amplify",
		})
		.toBe(true);
	expectNear(peakDb(await exportAudio(page, tool)), -26, TOLERANCE.aboutLevel, "the peak");
});
