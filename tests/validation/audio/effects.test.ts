import { clippedSamples, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	type Editor,
	effectSettings,
	expectNear,
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	problemAfter,
	selectAll,
	TOLERANCE,
	wait,
} from "./support.ts";

/** A dialog field shown to three decimals, such as Amplification (dB) 6.021. */
const SHOWN = 0.0005;

/** tone.wav open with all of it selected. */
async function toneSelected(): Promise<Editor> {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	return tool;
}

async function exportedPeak(tool: Editor): Promise<number> {
	return peakDb(await exported(tool));
}

test("audio.effects.amplify", async () => {
	const tool = await toneSelected();
	await tool.run("effect.amplify", { amplification: 6 });
	const audio = await exported(tool);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "peak");
	expect(clippedSamples(audio), "clipped samples").toBe(0);
});

test("audio.effects.new-peak", async () => {
	const tool = await toneSelected();
	const opened = await effectSettings(tool, "effect.amplify");
	expectNear(Number(opened.amplification), 6.021, SHOWN, "Amplification (dB) on opening");
	const typed = await effectSettings(tool, "effect.amplify", {
		settings: { newPeakAmplitude: -12 },
	});
	expectNear(Number(typed.amplification), -5.979, SHOWN, "Amplification (dB) after the new peak");
	await tool.run("effect.amplify", { newPeakAmplitude: -12 });
	expectNear(await exportedPeak(tool), -12, TOLERANCE.level, "peak");
});

test("audio.effects.clipping", async () => {
	const tool = await toneSelected();
	await expect(
		tool.run("effect.amplify", { amplification: 10 }),
		"Apply is disabled until Allow clipping is checked",
	).rejects.toThrow();
	expectNear(await exportedPeak(tool), -6.02, TOLERANCE.level, "peak after the refused Apply");
	await tool.run("effect.amplify", { amplification: 10, allowClipping: true });
	const audio = await exported(tool);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "peak");
	expect(clippedSamples(audio), "clipped samples").toBeGreaterThan(0);
});

test("audio.effects.nothing-selected", async () => {
	const tool = await openEditor("tone.wav");
	const problem = await problemAfter(tool, () => tool.run("effect.amplify"));
	expect(problem).toContain("Amplify");
	expect(problem).toContain("Ctrl + A");
	expectNear(await exportedPeak(tool), -6.02, TOLERANCE.level, "peak");
});

test("audio.effects.repeat", async () => {
	const tool = await toneSelected();
	await tool.run("effect.amplify", { amplification: -6 });
	await tool.run("effect.repeat-last");
	expect(tool.state().lastEffect, "Repeat Last Effect reads Repeat Amplify").toBe("Amplify");
	expectNear(await exportedPeak(tool), -18.06, TOLERANCE.level, "peak");
});

test("audio.effects.undo", async () => {
	const tool = await toneSelected();
	await tool.run("effect.amplify", { amplification: 6 });
	expectNear(await exportedPeak(tool), 0, TOLERANCE.level, "peak after Amplify");
	await tool.run("history.undo");
	expectSameAudio(await exported(tool), await fixtureAudio("tone.wav"));
});

test("audio.effects.presets", async () => {
	const tool = await toneSelected();
	await tool.run("effect.save-preset", {
		effect: "effect.amplify",
		name: "Quieter",
		settings: { amplification: -6 },
	});
	const chosen = await effectSettings(tool, "effect.amplify", { preset: "Quieter" });
	expectNear(Number(chosen.amplification), -6, 0.05, "Amplification (dB) after choosing Quieter");
});

test("audio.effects.preview", async () => {
	const tool = await toneSelected();
	await tool.run("effect.amplify", { amplification: -6, preview: true });
	expect(tool.state().transport.state, "the status bar during the preview").toBe("playing");
	await wait(tool, 1.5);
	expect(tool.state().transport.state, "the preview has ended").toBe("stopped");
	expectNear(await exportedPeak(tool), -6.02, TOLERANCE.level, "peak");
});
