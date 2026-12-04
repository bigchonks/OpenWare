import { type Audio, peakDb, sameSamples } from "@openware/e2e/audio";
import type { NativeLocator, NodeRef } from "@openware/e2e/native";
import {
	type App,
	applyEffect,
	choose,
	expect,
	expectNear,
	exportAudio,
	fixtureAudio,
	importEach,
	input,
	selectAll,
	selectTime,
	TOLERANCE,
	test,
	trackButton,
} from "./support.ts";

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

test("audio.auto-duck.duck", async ({ app }) => {
	await importEach(app, "tone3.wav", "voice.wav");
	await selectTime(app, { track: "tone3", start: 0, end: 3 });
	await applyEffect(app, ["Effect", "Volume and Compression", "Auto Duck"], {
		"Inner fade down length (seconds)": 0,
		"Inner fade up length (seconds)": 0,
	});
	await trackButton(app, "voice", "Mute").click();
	await expect.poll(() => trackButton(app, "voice", "Mute").isPressed()).toBe(true);
	const audio = await exportAudio(app);
	expectNear(peakDb(audio, { start: 1.2, end: 1.8 }), -18, TOLERANCE.aboutLevel, "ducked peak");
	expectNear(peakDb(audio, { start: 0, end: 0.4 }), -6.02, TOLERANCE.level, "peak before");
	expectNear(peakDb(audio, { start: 2.6, end: 3 }), -6.02, TOLERANCE.level, "peak after");
});

test("audio.auto-duck.no-control", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await choose(app, "Effect", "Volume and Compression", "Auto Duck");
	const alert = app.getByRole("alert");
	await expect.poll(() => shownText(app, alert)).toMatch(/control track/i);
	expect(await shownText(app, alert)).toMatch(/below/i);
	await input.press("Escape");
	await expect.poll(() => app.getByRole(["dialog", "alert"]).count()).toBe(0);
	const audio = await exportAudio(app);
	expect(sameSamples(samples(audio), samples(await fixtureAudio("tone.wav")))).toBe(true);
});
