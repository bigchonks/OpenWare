import { peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	type Editor,
	expectNear,
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	TOLERANCE,
	waveTrack,
} from "./support.ts";

function stack(tool: Editor): string[] {
	return waveTrack(tool).realtimeEffects.map((effect) => effect.name);
}

/** tone.wav with Amplify at -6 dB in its realtime stack, from the track's Effects panel. */
async function toneWithAmplify(): Promise<Editor> {
	const tool = await openEditor("tone.wav");
	await tool.run("track.effects", { track: 0 });
	expect(tool.state().effectsPanel, "the side panel shows tone's effects").toBe(0);
	await tool.run("realtime.add", { track: 0, name: "Amplify", settings: { amplification: -6 } });
	expect(stack(tool)).toEqual(["Amplify"]);
	return tool;
}

test("audio.realtime-effects.amplify", async () => {
	const tool = await toneWithAmplify();
	expectNear(peakDb(await exported(tool)), -12.04, TOLERANCE.level, "the peak");
	await tool.run("realtime.enable-all", { track: 0, on: false });
	expect(waveTrack(tool).realtimeEnabled, "Enable effects reads as off").toBe(false);
	expectSameAudio(await exported(tool), await fixtureAudio("tone.wav"));
});

test("audio.realtime-effects.bypass", async () => {
	const tool = await toneWithAmplify();
	await tool.run("realtime.enabled", { track: 0, effect: 0, on: false });
	expect(waveTrack(tool).realtimeEffects[0]?.enabled, "Amplify's Enabled is off").toBe(false);
	expectNear(peakDb(await exported(tool)), -6.02, TOLERANCE.level, "the peak");
});

test("audio.realtime-effects.order", async () => {
	const tool = await toneWithAmplify();
	const limiter = { threshold: -20, makeUpTarget: -20 };
	await tool.run("realtime.add", { track: 0, name: "Limiter", settings: limiter });
	await tool.run("realtime.move", { track: 0, effect: 1, to: 0 });
	expect(stack(tool), "Limiter sits above Amplify").toEqual(["Limiter", "Amplify"]);
	expectNear(peakDb(await exported(tool)), -26, TOLERANCE.aboutLevel, "the peak");
});
