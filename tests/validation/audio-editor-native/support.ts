import { isSilent, lengthSeconds, sameSamples } from "@openware/e2e/audio";
import { expect } from "vitest";
import type { AudioClip } from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import {
	clipSpans,
	decoded,
	type Editor,
	exported,
	makeTone,
	spanName,
	type Tone,
	wait,
} from "../audio/support.ts";

// Helpers for the native tool's own criteria: the test machine's audio devices and recording.

/** "About one second" of recording, as the criteria allow it. */
export const ABOUT_ONE_SECOND = [0.8, 1.6] as const;

/**
 * Gives Test Input a test-input.wav drawn from `values` to play in a loop, as on the test machine:
 * a tone as tone.wav is made, whose frequency and level the test checks what is recorded for.
 */
export async function feedTestInput(tool: Editor, values: Random): Promise<Tone> {
	const input = makeTone(values, {}, "test-input.wav");
	await tool.run("devices.test-input", { files: [input.file] });
	return input;
}

/** Chooses Audio Setup > Recording Channels > 1 (Mono). */
export async function recordMono(tool: Editor): Promise<void> {
	await tool.run("devices.recording-channels", { channels: 1 });
}

/** Starts recording with `command`, lets one second pass and stops with Space. */
export async function recordForASecond(tool: Editor, command = "transport.record"): Promise<void> {
	await tool.run(command);
	expect(tool.state().transport.state, "the status bar reads Recording.").toBe("recording");
	await wait(tool, 1);
	await tool.run("transport.play");
	expect(tool.state().transport.state, "the status bar reads Stopped.").toBe("stopped");
}

/** Expects a recorded clip's length to fall within a range of seconds. */
export function expectLength(
	clip: AudioClip | undefined,
	[shortest, longest]: readonly [number, number],
): void {
	const length = (clip?.end ?? 0) - (clip?.start ?? 0);
	expect(length, "seconds recorded").toBeGreaterThanOrEqual(shortest);
	expect(length, "seconds recorded").toBeLessThanOrEqual(longest);
}

/** Expects the first track, `tone`, to hold its one clip with the tone's samples, exported alone. */
export async function expectToneUnchanged(tool: Editor, tone: Tone): Promise<void> {
	expect(clipSpans(tool, 0)).toEqual([spanName("tone", 0, tone.seconds)]);
	await tool.run("track.solo", { track: 0, on: true });
	const [audio, original] = [await exported(tool), await decoded(tone.file)];
	const expected = original.channels[0] ?? new Float32Array();
	const samples = audio.channels[0] ?? new Float32Array();
	const same = sameSamples(samples.subarray(0, expected.length), expected);
	expect(same, "tone matches the tone opened").toBe(true);
	expect(isSilent(audio, { start: lengthSeconds(original) }), "nothing follows tone").toBe(true);
}
