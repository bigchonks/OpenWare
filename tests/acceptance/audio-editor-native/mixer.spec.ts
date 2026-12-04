import { peakDb } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	dialog,
	expect,
	expectNear,
	exportAudio,
	importEach,
	TOLERANCE,
	test,
	track,
	trackButton,
} from "./support.ts";

/** Imports `names` and opens View > Mixer. */
async function withMixer(app: App, ...names: string[]): Promise<void> {
	await importEach(app, ...names);
	await choose(app, "View", "Mixer");
	await dialog(app, "Mixer").waitFor("visible");
}

function strip(app: App, name: string): NativeLocator {
	return dialog(app, "Mixer").getByRole("group", { name });
}

test("audio.mixer.gain", async ({ app }) => {
	await withMixer(app, "tone.wav");
	await strip(app, "tone").getByRole("slider", { name: "Gain" }).press("PageDown");
	await expect
		.poll(() => track(app, "tone").getByRole("slider", { name: "Gain" }).value())
		.toBeCloseTo(-6, 1);
	expectNear(peakDb(await exportAudio(app)), -12.04, TOLERANCE.level, "the peak");
});

test("audio.mixer.mute", async ({ app }) => {
	await withMixer(app, "tone.wav", "gap.wav");
	await button(strip(app, "gap"), "Mute").click();
	await expect.poll(() => trackButton(app, "gap", "Mute").isPressed()).toBe(true);
});
