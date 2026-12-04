import { type Audio, isSilent, sameSamples, strongestFrequency } from "@openware/e2e/audio";
import type { NativeLocator, NodeRef } from "@openware/e2e/native";
import {
	type App,
	applyEffect,
	button,
	choose,
	dialog,
	expect,
	exportAudio,
	fixtureAudio,
	importEach,
	input,
	selectAll,
	test,
} from "./support.ts";

const VOCODER: [string, ...string[]] = ["Effect", "Distortion and Modulation", "Vocoder"];

const samples = (audio: Audio): Float32Array => audio.channels[0] ?? new Float32Array();

/** Every name, description and text shown by the matches of `scope` and everything inside them. */
async function shownText(app: App, scope: NativeLocator): Promise<string> {
	const parts: string[] = [];
	const visit = async (ref: NodeRef): Promise<void> => {
		parts.push(await app.atspi.name(ref), await app.atspi.description(ref));
		if ((await app.atspi.interfaces(ref)).includes("org.a11y.atspi.Text"))
			parts.push(await app.atspi.text(ref));
		for (const child of await app.atspi.children(ref).catch(() => [])) await visit(child);
	};
	for (const ref of await scope.all()) await visit(ref);
	return parts.filter((part) => part !== "").join("\n");
}

test("audio.vocoder.noise", async ({ app }) => {
	await importEach(app, "stereo.wav");
	await selectAll(app);
	await applyEffect(app, VOCODER, {
		"Amplitude of carrier wave (percent)": 0,
		"Amplitude of white noise (percent)": 100,
	});
	const audio = await exportAudio(app);
	expect(isSilent(audio, "whole", 0)).toBe(false);
	const strongest = strongestFrequency(audio, "whole");
	expect(strongest).toBeGreaterThanOrEqual(300);
	expect(strongest).toBeLessThanOrEqual(600);
});

test("audio.vocoder.mono", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await choose(app, ...VOCODER);
	const window = dialog(app, "Vocoder");
	await window.waitFor("visible");
	await button(window, "Apply").click();
	await expect.poll(() => shownText(app, app.getByRole("alert"))).toMatch(/stereo/i);
	await input.press("Escape");
	await expect.poll(() => app.getByRole(["dialog", "alert"]).count()).toBe(0);
	const audio = await exportAudio(app);
	expect(sameSamples(samples(audio), samples(await fixtureAudio("tone.wav")))).toBe(true);
});
