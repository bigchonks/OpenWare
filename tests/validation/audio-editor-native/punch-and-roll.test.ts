import {
	isSilent,
	lengthSeconds,
	sameSamples,
	sampleRange,
	strongestFrequency,
} from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	decoded,
	expectNear,
	exported,
	makeGap,
	openFiles,
	random,
	setCursor,
	TOLERANCE,
	wait,
} from "../audio/support.ts";
import { feedTestInput, recordMono } from "./support.ts";

test("audio.punch-and-roll.replace", async () => {
	const values = random("audio.punch-and-roll.replace");
	const gap = makeGap(values);
	const tool = await openFiles(gap.file);
	const input = await feedTestInput(tool, values);
	await recordMono(tool);
	await setCursor(tool, 2);
	await tool.run("transport.punch-and-roll");
	// The 5 s pre-roll starts at the project's start, 2 s before the cursor; recording follows.
	await wait(tool, 3.25);
	const { state, position } = tool.state().transport;
	expect(state, "the status bar reads Recording.").toBe("recording");
	expect(position, "the audio position has passed 3.0 s").toBeGreaterThan(3);
	await tool.run("transport.play");
	expect(tool.state().transport.state).toBe("stopped");
	const [audio, original] = [await exported(tool), await decoded(gap.file)];
	const [from, to] = sampleRange(original, { start: 0, end: gap.ends });
	expect(
		sameSamples(
			(audio.channels[0] ?? new Float32Array()).subarray(from, to),
			(original.channels[0] ?? new Float32Array()).subarray(from, to),
		),
		`0 to ${gap.ends} s still holds gap's tone`,
	).toBe(true);
	const silent = { start: gap.ends, end: 1.95 };
	expect(isSilent(audio, silent), `${gap.ends} to 1.95 s is still silent`).toBe(true);
	expect(lengthSeconds(audio), "the recording runs past 3.0 s").toBeGreaterThan(3);
	for (const span of [{ start: 2.05, end: 2.5 }, { start: 2.05 }]) {
		expectNear(
			strongestFrequency(audio, span) / input.frequency,
			1,
			TOLERANCE.frequency,
			`frequency from ${span.start} to ${span.end ?? "the end"} s over Test Input's`,
		);
	}
});
