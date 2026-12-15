import { readdirSync } from "node:fs";
import { join } from "node:path";
import { peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { AudioPlugin } from "../../../packages/tool-sdk/src/headless/index.ts";
import { ROOT } from "../../harness/validation.ts";
import {
	db,
	type Editor,
	expectNear,
	exported,
	fixture,
	makeTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
	waveTrack,
} from "../audio/support.ts";

const PLUGIN = "Simple Amplifier";
const BUNDLE = "eg-amp.lv2";

/** Puts eg-amp.lv2 in a plug-in folder and scans for it, as the criteria's given means. */
async function installPlugin(tool: Editor): Promise<void> {
	const folder = join(ROOT, "product/fixtures", process.env.OPENWARE_PROJECT ?? "", BUNDLE);
	const files = readdirSync(folder).map((name) => fixture(`${BUNDLE}/${name}`));
	await tool.run("plugins.install", { bundle: BUNDLE, files });
	await tool.run("plugins.rescan");
}

function amplifier(tool: Editor): AudioPlugin | undefined {
	return tool.state().plugins?.find((plugin) => plugin.name === PLUGIN);
}

async function exportedPeak(tool: Editor): Promise<number> {
	return peakDb(await exported(tool));
}

test("audio.plugins.apply", async () => {
	const tone = makeTone(random("audio.plugins.apply"));
	const tool = await openFiles(tone.file);
	await installPlugin(tool);
	await selectAll(tool);
	await tool.run("effect.plugin", { plugin: PLUGIN, settings: { gain: -6 } });
	expectNear(await exportedPeak(tool), db(tone.amplitude) - 6, TOLERANCE.level, "the peak");
});

test("audio.plugins.disable", async () => {
	const tone = makeTone(random("audio.plugins.disable"));
	const tool = await openFiles(tone.file);
	await installPlugin(tool);
	expect(amplifier(tool)?.menu?.[0], "the Effect menu lists it once found").toBe("Effect");
	await tool.run("plugins.enable", { plugin: PLUGIN, on: false });
	expect(amplifier(tool)?.enabled, "checked in the Plugin Manager").toBe(false);
	expect(amplifier(tool)?.menu, "the menus while it is disabled").toBeNull();
	await selectAll(tool);
	await expect(
		tool.run("effect.plugin", { plugin: PLUGIN, settings: { gain: -6 } }),
		"a disabled plug-in cannot be applied",
	).rejects.toThrow();
	expectNear(
		await exportedPeak(tool),
		db(tone.amplitude),
		TOLERANCE.level,
		"the peak while it is disabled",
	);
	await tool.run("plugins.enable", { plugin: PLUGIN, on: true });
	expect(amplifier(tool)?.menu?.[0], "checking it again brings it back").toBe("Effect");
	await tool.run("effect.plugin", { plugin: PLUGIN, settings: { gain: -6 } });
	expectNear(
		await exportedPeak(tool),
		db(tone.amplitude) - 6,
		TOLERANCE.level,
		"the peak once it is enabled",
	);
});

test("audio.plugins.realtime", async () => {
	const tone = makeTone(random("audio.plugins.realtime"));
	const tool = await openFiles(tone.file);
	await installPlugin(tool);
	await tool.run("track.effects", { track: 0 });
	await tool.run("realtime.add", { track: 0, name: PLUGIN, settings: { gain: -6 } });
	const stack = waveTrack(tool).realtimeEffects.map((effect) => effect.name);
	expect(stack, "tone's realtime effects").toEqual([PLUGIN]);
	expectNear(await exportedPeak(tool), db(tone.amplitude) - 6, TOLERANCE.level, "the peak");
});
