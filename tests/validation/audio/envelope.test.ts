import { peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { type Editor, expectNear, exported, openEditor, TOLERANCE, waveTrack } from "./support.ts";

/** Drags the tone clip's envelope at `time` to `value`, a share of full level. */
async function envelopePoint(tool: Editor, time: number, value: number): Promise<void> {
	await tool.run("clip.envelope-point", { track: 0, clip: 0, time, value });
}

function envelope(tool: Editor) {
	return waveTrack(tool).clips[0]?.envelope ?? [];
}

test("audio.envelope.one-point", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("tool.envelope");
	expect(tool.state().tool, "Envelope Tool reads as pressed").toBe("envelope");
	// Halfway between the top edge and the centre line.
	await envelopePoint(tool, 0.5, 0.5);
	expect(envelope(tool)).toHaveLength(1);
	const audio = await exported(tool);
	for (const span of ["first 10 %", "middle half", "last 10 %"] as const) {
		expectNear(peakDb(audio, span), -12, TOLERANCE.aboutLevel, `the peak of the ${span}`);
	}
});

test("audio.envelope.ramp", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("tool.envelope");
	await envelopePoint(tool, 0.25, 1);
	await envelopePoint(tool, 0.75, 0.5);
	expect(envelope(tool)).toHaveLength(2);
	const audio = await exported(tool);
	expectNear(peakDb(audio, { start: 0, end: 0.2 }), -6.02, TOLERANCE.level, "the peak to 0.2 s");
	const end = peakDb(audio, { start: 0.8, end: 1 });
	expectNear(end, -12, TOLERANCE.aboutLevel, "the peak from 0.8 s");
});
