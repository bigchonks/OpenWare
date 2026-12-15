import { peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	decoded,
	type Editor,
	expectNear,
	expectSameAudio,
	exported,
	makeTone,
	openFiles,
	random,
	TOLERANCE,
	type Tone,
	waveTrack,
} from "./support.ts";

function stack(tool: Editor): string[] {
	return waveTrack(tool).realtimeEffects.map((effect) => effect.name);
}

/** A tone drawn for `id` with Amplify at a drawn gain in its realtime stack, from the track's Effects panel. */
async function toneWithAmplify(id: string): Promise<{ tool: Editor; tone: Tone; gain: number }> {
	const values = random(id);
	const [tone, gain] = [makeTone(values), values.int(-9, -3)];
	const tool = await openFiles(tone.file);
	await tool.run("track.effects", { track: 0 });
	expect(tool.state().effectsPanel, "the side panel shows tone's effects").toBe(0);
	await tool.run("realtime.add", { track: 0, name: "Amplify", settings: { amplification: gain } });
	expect(stack(tool)).toEqual(["Amplify"]);
	return { tool, tone, gain };
}

test("audio.realtime-effects.amplify", async () => {
	const { tool, tone, gain } = await toneWithAmplify("audio.realtime-effects.amplify");
	expectNear(peakDb(await exported(tool)), db(tone.amplitude) + gain, TOLERANCE.level, "the peak");
	await tool.run("realtime.enable-all", { track: 0, on: false });
	expect(waveTrack(tool).realtimeEnabled, "Enable effects reads as off").toBe(false);
	expectSameAudio(await exported(tool), await decoded(tone.file));
});

test("audio.realtime-effects.bypass", async () => {
	const { tool, tone } = await toneWithAmplify("audio.realtime-effects.bypass");
	await tool.run("realtime.enabled", { track: 0, effect: 0, on: false });
	expect(waveTrack(tool).realtimeEffects[0]?.enabled, "Amplify's Enabled is off").toBe(false);
	expectNear(peakDb(await exported(tool)), db(tone.amplitude), TOLERANCE.level, "the peak");
});

test("audio.realtime-effects.order", async () => {
	const { tool, gain } = await toneWithAmplify("audio.realtime-effects.order");
	const threshold = random("audio.realtime-effects.order limit").int(-24, -16);
	const limiter = { threshold, makeUpTarget: threshold };
	await tool.run("realtime.add", { track: 0, name: "Limiter", settings: limiter });
	await tool.run("realtime.move", { track: 0, effect: 1, to: 0 });
	expect(stack(tool), "Limiter sits above Amplify").toEqual(["Limiter", "Amplify"]);
	expectNear(peakDb(await exported(tool)), threshold + gain, TOLERANCE.aboutLevel, "the peak");
});
