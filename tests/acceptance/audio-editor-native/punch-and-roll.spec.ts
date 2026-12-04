import {
	isSilent,
	lengthSeconds,
	sameSamples,
	sampleRange,
	strongestFrequency,
} from "@openware/e2e/audio";
import {
	audioPosition,
	choose,
	expect,
	expectNear,
	expectStatus,
	exportAudio,
	fixtureAudio,
	importEach,
	input,
	press,
	setCursor,
	TOLERANCE,
	test,
} from "./support.ts";

test("audio.punch-and-roll.replace", async ({ app }) => {
	await importEach(app, "gap.wav");
	await choose(app, "Audio Setup", "Recording Channels", "1 (Mono)");
	await setCursor(app, { track: "gap", at: 2 });
	await press(app, "Shift+D");
	await expect
		.poll(() => audioPosition(app), { intervals: [100], timeout: 15_000 })
		.toBeGreaterThan(3);
	await input.press("Space");
	await expectStatus(app, "Stopped.");
	const [audio, gap] = [await exportAudio(app), await fixtureAudio("gap.wav")];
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
