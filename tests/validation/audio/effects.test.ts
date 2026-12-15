import { clippedSamples, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	db,
	decoded,
	type Editor,
	effectSettings,
	expectNear,
	expectSameAudio,
	exported,
	makeTone,
	openFiles,
	problemAfter,
	random,
	selectAll,
	TOLERANCE,
	type Tone,
	wait,
	word,
} from "./support.ts";

/** A dialog field shown to three decimals, such as Amplification (dB) 6.021. */
const SHOWN = 0.0005;

/** A tone drawn from `values` open with all of it selected. */
async function toneSelected(values: Random): Promise<{ tool: Editor; tone: Tone }> {
	const tone = makeTone(values);
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	return { tool, tone };
}

async function exportedPeak(tool: Editor): Promise<number> {
	return peakDb(await exported(tool));
}

test("audio.effects.amplify", async () => {
	const { tool, tone } = await toneSelected(random("audio.effects.amplify"));
	// Up to 0.2 dB short of full scale.
	const amplification = Math.floor((-db(tone.amplitude) - 0.2) * 10) / 10;
	await tool.run("effect.amplify", { amplification });
	const audio = await exported(tool);
	expectNear(peakDb(audio), db(tone.amplitude) + amplification, TOLERANCE.level, "peak");
	expect(clippedSamples(audio), "clipped samples").toBe(0);
});

test("audio.effects.new-peak", async () => {
	const values = random("audio.effects.new-peak");
	const tone = makeTone(values);
	const newPeakAmplitude = values.int(-15, -9);
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	// The tone's peak sample, as the dialog measures it.
	const peak = peakDb(await decoded(tone.file));
	const opened = await effectSettings(tool, "effect.amplify");
	expectNear(Number(opened.amplification), -peak, SHOWN, "Amplification (dB) on opening");
	const typed = await effectSettings(tool, "effect.amplify", { settings: { newPeakAmplitude } });
	const needed = newPeakAmplitude - peak;
	expectNear(Number(typed.amplification), needed, SHOWN, "Amplification (dB) after the new peak");
	await tool.run("effect.amplify", { newPeakAmplitude });
	expectNear(await exportedPeak(tool), newPeakAmplitude, TOLERANCE.level, "peak");
});

test("audio.effects.clipping", async () => {
	const values = random("audio.effects.clipping");
	const { tool, tone } = await toneSelected(values);
	// At least 2 dB more than the tone has room for.
	const amplification = Math.ceil(-db(tone.amplitude)) + values.int(2, 4);
	await expect(
		tool.run("effect.amplify", { amplification }),
		"Apply is disabled until Allow clipping is checked",
	).rejects.toThrow();
	const level = db(tone.amplitude);
	expectNear(await exportedPeak(tool), level, TOLERANCE.level, "peak after the refused Apply");
	await tool.run("effect.amplify", { amplification, allowClipping: true });
	const audio = await exported(tool);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "peak");
	expect(clippedSamples(audio), "clipped samples").toBeGreaterThan(0);
});

test("audio.effects.nothing-selected", async () => {
	const tone = makeTone(random("audio.effects.nothing-selected"));
	const tool = await openFiles(tone.file);
	const problem = await problemAfter(tool, () => tool.run("effect.amplify"));
	expect(problem).toContain("Amplify");
	expect(problem).toContain("Ctrl + A");
	expectNear(await exportedPeak(tool), db(tone.amplitude), TOLERANCE.level, "peak");
});

test("audio.effects.repeat", async () => {
	const values = random("audio.effects.repeat");
	const { tool, tone } = await toneSelected(values);
	const amplification = values.int(-8, -3);
	await tool.run("effect.amplify", { amplification });
	await tool.run("effect.repeat-last");
	expect(tool.state().lastEffect, "Repeat Last Effect reads Repeat Amplify").toBe("Amplify");
	const peak = db(tone.amplitude) + 2 * amplification;
	expectNear(await exportedPeak(tool), peak, TOLERANCE.level, "peak");
});

test("audio.effects.undo", async () => {
	const { tool, tone } = await toneSelected(random("audio.effects.undo"));
	const amplification = Math.floor((-db(tone.amplitude) - 0.2) * 10) / 10;
	await tool.run("effect.amplify", { amplification });
	const peak = db(tone.amplitude) + amplification;
	expectNear(await exportedPeak(tool), peak, TOLERANCE.level, "peak after Amplify");
	await tool.run("history.undo");
	expectSameAudio(await exported(tool), await decoded(tone.file));
});

test("audio.effects.presets", async () => {
	const values = random("audio.effects.presets");
	const { tool } = await toneSelected(values);
	const [name, amplification] = [word(values), values.int(-12, -3)];
	await tool.run("effect.save-preset", {
		effect: "effect.amplify",
		name,
		settings: { amplification },
	});
	const chosen = await effectSettings(tool, "effect.amplify", { preset: name });
	expectNear(
		Number(chosen.amplification),
		amplification,
		0.05,
		`Amplification (dB) after choosing ${name}`,
	);
});

test("audio.effects.preview", async () => {
	const { tool, tone } = await toneSelected(random("audio.effects.preview"));
	await tool.run("effect.amplify", { amplification: -6, preview: true });
	expect(tool.state().transport.state, "the status bar during the preview").toBe("playing");
	await wait(tool, tone.seconds + 0.5);
	expect(tool.state().transport.state, "the preview has ended").toBe("stopped");
	expectNear(await exportedPeak(tool), db(tone.amplitude), TOLERANCE.level, "peak");
});
