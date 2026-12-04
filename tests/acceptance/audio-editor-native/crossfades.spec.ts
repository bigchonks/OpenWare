import { peakDb, rmsDb } from "@openware/e2e/audio";
import {
	applyEffect,
	choose,
	expect,
	expectNear,
	expectSelection,
	expectSpans,
	exportAudio,
	importEach,
	selectAll,
	selectTime,
	setCursor,
	TOLERANCE,
	test,
	trackButton,
} from "./support.ts";

test("audio.crossfades.clips", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setCursor(app, { track: "tone", at: 0.5 });
	await choose(app, "Edit", "Audio Clips", "Split");
	await expectSpans(app, "tone", ["tone, 0.000 to 0.500 s", "tone, 0.500 to 1.000 s"]);
	await selectTime(app, { track: "tone", start: 0.4, end: 0.6 });
	await choose(app, "Effect", "Fading", "Crossfade Clips");
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
	const audio = await exportAudio(app);
	expectNear(peakDb(audio, { start: 0, end: 0.3 }), -6.02, TOLERANCE.level, "peak of 0 to 0.3 s");
	expectNear(peakDb(audio, { start: 0.7, end: 1 }), -6.02, TOLERANCE.level, "peak of 0.7 to 1 s");
});

test("audio.crossfades.tracks", async ({ app }) => {
	await importEach(app, "tone.wav", "tone.wav");
	await selectAll(app);
	await expectSelection(app, 0, 1);
	await applyEffect(app, ["Effect", "Fading", "Crossfade Tracks"], {
		"Fade type": "Constant Gain",
	});
	const firstExport = await exportAudio(app);
	const mute = trackButton(app, "tone", "Mute", 1);
	await mute.click();
	await expect.poll(() => mute.isPressed()).toBe(true);
	const secondExport = await exportAudio(app);
	for (let tenth = 0; tenth < 10; tenth++) {
		const span = { start: tenth / 10, end: (tenth + 1) / 10 };
		expectNear(
			peakDb(firstExport, span),
			-6.02,
			TOLERANCE.level,
			`peak of ${span.start} to ${span.end} s`,
		);
	}
	expect(
		rmsDb(secondExport, "first 10 %") - rmsDb(secondExport, "last 10 %"),
	).toBeGreaterThanOrEqual(15);
});
