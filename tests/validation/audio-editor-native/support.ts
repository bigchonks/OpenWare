import { isSilent, lengthSeconds, sameSamples } from "@openware/e2e/audio";
import { expect } from "vitest";
import type { AudioClip } from "../../../packages/tool-sdk/src/headless/index.ts";
import { clipSpans, type Editor, exported, fixture, fixtureAudio, wait } from "../audio/support.ts";

// Helpers for the native tool's own criteria: the test machine's audio devices and recording.

/** "About one second" of recording, as the criteria allow it. */
export const ABOUT_ONE_SECOND = [0.8, 1.6] as const;

/** Gives Test Input test-input.wav to play in a loop, as on the test machine. */
export async function feedTestInput(tool: Editor): Promise<void> {
	await tool.run("devices.test-input", { files: [fixture("test-input.wav")] });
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

/** Expects the first track, tone, to hold its one clip with tone.wav's samples, exported alone. */
export async function expectToneUnchanged(tool: Editor): Promise<void> {
	expect(clipSpans(tool, 0)).toEqual(["tone, 0.000 to 1.000 s"]);
	await tool.run("track.solo", { track: 0, on: true });
	const [audio, original] = [await exported(tool), await fixtureAudio("tone.wav")];
	const tone = original.channels[0] ?? new Float32Array();
	const samples = audio.channels[0] ?? new Float32Array();
	expect(sameSamples(samples.subarray(0, tone.length), tone), "tone matches tone.wav").toBe(true);
	expect(isSilent(audio, { start: lengthSeconds(original) }), "nothing follows tone").toBe(true);
}
