import { lengthSeconds, sameSamples, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	decoded,
	expectNear,
	exported,
	hundredths,
	makeRamp,
	makeTone,
	openFiles,
	RATE,
	random,
	select,
	selectAll,
	spanName,
	TOLERANCE,
} from "./support.ts";

test("audio.repeat.twice", async () => {
	const values = random("audio.repeat.twice");
	const tone = makeTone(values);
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.repeat", { numberOfRepeatsToAdd: 2 });
	const audio = await exported(tool);
	const length = 3 * tone.seconds;
	expectNear(lengthSeconds(audio), length, TOLERANCE.length, "length");
	const { frequency } = tone;
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, length)]);

	// A part of a ramp, unlike the audio around it, shows where each copy goes.
	const ramp = makeRamp(values);
	const start = hundredths(values, 0.3, 0.4);
	const end = Math.round((start + hundredths(values, 0.1, 0.2)) * 100) / 100;
	const other = await openFiles(ramp.file);
	await select(other, start, end);
	await other.run("effect.repeat", { numberOfRepeatsToAdd: 3 });
	const [repeated, original] = [await exported(other), await decoded(ramp.file)].map(
		({ channels }) => channels[0] ?? new Float32Array(),
	);
	const at = (seconds: number) => Math.round(seconds * RATE);
	const [upTo, piece, rest] = [
		original?.subarray(0, at(end)) ?? [],
		original?.subarray(at(start), at(end)) ?? [],
		original?.subarray(at(end)) ?? [],
	];
	const expected = [...upTo, ...piece, ...piece, ...piece, ...rest];
	const same = sameSamples(repeated ?? new Float32Array(), Float32Array.from(expected));
	expect(same, "the copies follow straight after the selection").toBe(true);
});
