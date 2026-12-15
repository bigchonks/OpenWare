import { peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	type Editor,
	expectNear,
	exported,
	hundredths,
	makeTone,
	openFiles,
	random,
	TOLERANCE,
	waveTrack,
} from "./support.ts";

/** Drags the tone clip's envelope at `time` to `value`, a share of full level. */
async function envelopePoint(tool: Editor, time: number, value: number): Promise<void> {
	await tool.run("clip.envelope-point", { track: 0, clip: 0, time, value });
}

function envelope(tool: Editor) {
	return waveTrack(tool).clips[0]?.envelope ?? [];
}

test("audio.envelope.one-point", async () => {
	const values = random("audio.envelope.one-point");
	const tone = makeTone(values);
	const [time, value] = [hundredths(values, 0.2, tone.seconds - 0.2), values.int(30, 70) / 100];
	const tool = await openFiles(tone.file);
	await tool.run("tool.envelope");
	expect(tool.state().tool, "Envelope Tool reads as pressed").toBe("envelope");
	await envelopePoint(tool, time, value);
	expect(envelope(tool)).toHaveLength(1);
	const audio = await exported(tool);
	const level = db(tone.amplitude * value);
	for (const span of ["first 10 %", "middle half", "last 10 %"] as const) {
		expectNear(peakDb(audio, span), level, TOLERANCE.aboutLevel, `the peak of the ${span}`);
	}
});

test("audio.envelope.ramp", async () => {
	const values = random("audio.envelope.ramp");
	const tone = makeTone(values);
	const first = hundredths(values, 0.2, 0.35);
	const second = hundredths(values, first + 0.3, tone.seconds - 0.25);
	const value = values.int(30, 70) / 100;
	const tool = await openFiles(tone.file);
	await tool.run("tool.envelope");
	await envelopePoint(tool, first, 1);
	await envelopePoint(tool, second, value);
	expect(envelope(tool)).toHaveLength(2);
	const audio = await exported(tool);
	const before = { start: 0, end: first - 0.05 };
	expectNear(
		peakDb(audio, before),
		db(tone.amplitude),
		TOLERANCE.level,
		"the peak before the first point",
	);
	const after = peakDb(audio, { start: second + 0.05, end: tone.seconds });
	expectNear(
		after,
		db(tone.amplitude * value),
		TOLERANCE.aboutLevel,
		"the peak after the second point",
	);
});
