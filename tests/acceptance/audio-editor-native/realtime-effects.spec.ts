import { peakDb, sameSamples } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	dialog,
	expect,
	expectNear,
	exportAudio,
	fixtureAudio,
	importEach,
	input,
	menuItem,
	type Setting,
	setControls,
	settle,
	TOLERANCE,
	test,
	trackButton,
} from "./support.ts";

function effectsPanel(app: App): NativeLocator {
	return app.getByRole("region", { name: "Realtime effects" });
}

function effect(app: App, name: string): NativeLocator {
	return effectsPanel(app).getByRole("group", { name });
}

/** Adds an effect to the open panel's stack from Add effect, then sets and applies its settings. */
async function addEffect(
	app: App,
	path: [string, string],
	settings: Record<string, Setting>,
): Promise<void> {
	await button(effectsPanel(app), "Add effect").click();
	for (const name of path) await menuItem(app, name).click();
	const window = dialog(app, path[1]);
	await window.waitFor("visible");
	await setControls(window, settings);
	await button(window, "Apply").click();
	await window.waitFor("detached");
	await effect(app, path[1]).waitFor("visible");
}

/** Imports tone.wav and puts Amplify at -6 dB in its realtime stack. */
async function toneWithAmplify(app: App): Promise<void> {
	await importEach(app, "tone.wav");
	await trackButton(app, "tone", "Effects").click();
	await effectsPanel(app).waitFor("visible");
	await addEffect(app, ["Volume and Compression", "Amplify"], { "Amplification (dB)": -6 });
}

async function centre(locator: NativeLocator, height = 0.5): Promise<{ x: number; y: number }> {
	const box = await locator.boundingBox();
	return { x: box.x + box.width / 2, y: box.y + box.height * height };
}

test("audio.realtime-effects.amplify", async ({ app }) => {
	await toneWithAmplify(app);
	expectNear(peakDb(await exportAudio(app)), -12.04, TOLERANCE.level, "the peak");
	const enable = button(effectsPanel(app), "Enable effects");
	await enable.click();
	await expect.poll(() => enable.isPressed()).toBe(false);
	const [audio, original] = [await exportAudio(app), await fixtureAudio("tone.wav")];
	expect(
		sameSamples(
			audio.channels[0] ?? new Float32Array(),
			original.channels[0] ?? new Float32Array(),
		),
		"the export with the stack off matches tone.wav",
	).toBe(true);
});

test("audio.realtime-effects.bypass", async ({ app }) => {
	await toneWithAmplify(app);
	const enabled = button(effect(app, "Amplify"), "Enabled");
	await enabled.click();
	await expect.poll(() => enabled.isPressed()).toBe(false);
	expectNear(peakDb(await exportAudio(app)), -6.02, TOLERANCE.level, "the peak");
});

test("audio.realtime-effects.order", async ({ app }) => {
	await toneWithAmplify(app);
	await addEffect(app, ["Volume and Compression", "Limiter"], {
		"Threshold (dB)": -20,
		"Make-up target (dB)": -20,
	});
	const [limiter, amplify] = [effect(app, "Limiter"), effect(app, "Amplify")];
	await input.drag(await centre(limiter), await centre(amplify, 0.2));
	await settle();
	await expect
		.poll(async () => (await centre(limiter)).y < (await centre(amplify)).y, {
			message: "Limiter sits above Amplify",
		})
		.toBe(true);
	expectNear(peakDb(await exportAudio(app)), -26, TOLERANCE.aboutLevel, "the peak");
});
