import { expect, test } from "@openware/e2e";
import { peakDb, rmsDb } from "@openware/e2e/audio";
import {
	applyEffect,
	choose,
	expectNear,
	expectSelection,
	expectSpans,
	exportAudio,
	openWith,
	selectAll,
	selectTime,
	setCursor,
	TOLERANCE,
	trackButton,
} from "./support.ts";

test("audio.crossfades.clips", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setCursor(page, tool, { track: "tone", at: 0.5 });
	await choose(tool, "Edit", "Audio Clips", "Split");
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.500 s", "tone, 0.500 to 1.000 s"]);
	await selectTime(page, tool, { track: "tone", start: 0.4, end: 0.6 });
	await choose(tool, "Effect", "Fading", "Crossfade Clips");
	const audio = await exportAudio(page, tool);
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"]);
	expectNear(peakDb(audio, { start: 0, end: 0.3 }), -6.02, TOLERANCE.level, "peak of 0 to 0.3 s");
	expectNear(peakDb(audio, { start: 0.7, end: 1 }), -6.02, TOLERANCE.level, "peak of 0.7 to 1 s");
});

test("audio.crossfades.tracks", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "tone.wav");
	await selectAll(tool);
	await expectSelection(tool, 0, 1);
	await applyEffect(tool, ["Effect", "Fading", "Crossfade Tracks"], {
		"Fade type": "Constant Gain",
	});
	const firstExport = await exportAudio(page, tool);
	await trackButton(tool, "tone", "Mute", 1).click();
	const secondExport = await exportAudio(page, tool);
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
