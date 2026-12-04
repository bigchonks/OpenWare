import {
	isSilent,
	lengthSeconds,
	sameSamples,
	sampleRange,
	strongestFrequency,
} from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	exported,
	fixtureAudio,
	openEditor,
	setCursor,
	TOLERANCE,
	wait,
} from "../audio/support.ts";
import { feedTestInput, recordMono } from "./support.ts";

test("audio.punch-and-roll.replace", async () => {
	const tool = await openEditor("gap.wav");
	await feedTestInput(tool);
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
	const [audio, gap] = [await exported(tool), await fixtureAudio("gap.wav")];
	const [from, to] = sampleRange(gap, { start: 0, end: 0.5 });
	expect(
		sameSamples(
			(audio.channels[0] ?? new Float32Array()).subarray(from, to),
			(gap.channels[0] ?? new Float32Array()).subarray(from, to),
		),
		"0 to 0.5 s still holds gap's tone",
	).toBe(true);
	expect(isSilent(audio, { start: 0.5, end: 1.95 }), "0.5 to 1.95 s is still silent").toBe(true);
	expect(lengthSeconds(audio), "the recording runs past 3.0 s").toBeGreaterThan(3);
	for (const span of [{ start: 2.05, end: 2.5 }, { start: 2.05 }]) {
		expectNear(
			strongestFrequency(audio, span) / 440,
			1,
			TOLERANCE.frequency,
			`frequency from ${span.start} to ${span.end ?? "the end"} s over 440 Hz`,
		);
	}
});
