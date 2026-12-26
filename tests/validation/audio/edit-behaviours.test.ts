import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	db,
	detachAtSilences,
	expectNear,
	exported,
	hundredths,
	labelSpans,
	makeGap,
	makeTone,
	openEditor,
	openFiles,
	random,
	select,
	selectAll,
	setCursor,
	spanName,
	TOLERANCE,
	trackNames,
	waveTrack,
	word,
} from "./support.ts";

test("audio.edit-behaviours.select-all", async () => {
	const values = random("audio.edit-behaviours.select-all");
	const tone = makeTone(values);
	const amplification = values.int(-9, -3);
	const tool = await openFiles(tone.file);
	await tool.run("preferences.set", { selectAllAudioIfSelectionRequired: true });
	await tool.run("effect.amplify", { amplification });
	expect(tool.state().problem, "no message").toBeNull();
	const peak = db(tone.amplitude) + amplification;
	expectNear(peakDb(await exported(tool)), peak, TOLERANCE.level, "peak");
});

test("audio.edit-behaviours.move-clips", async () => {
	const gap = makeGap(random("audio.edit-behaviours.move-clips"));
	const tool = await openFiles(gap.file);
	await detachAtSilences(tool, gap);
	await tool.run("preferences.set", { editingAClipCanMoveOtherClips: true });
	await tool.run("select.clip", { track: 0, clip: 0 });
	await tool.run("edit.delete");
	// The second clip moves up to where the deleted one started.
	const length = gap.seconds - gap.resumes;
	expect(clipSpans(tool)).toEqual([spanName("gap", 0, length)]);
	expectNear(lengthSeconds(await exported(tool)), length, TOLERANCE.length, "length");
});

test("audio.edit-behaviours.new-clips", async () => {
	const values = random("audio.edit-behaviours.new-clips");
	const tone = makeTone(values);
	const at = hundredths(values, 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await tool.run("preferences.set", { alwaysPasteAudioAsNewClips: true });
	await selectAll(tool);
	await tool.run("edit.copy");
	await setCursor(tool, at);
	await tool.run("edit.paste");
	const [before, pasted, after, ...more] = clipSpans(tool);
	expect(more, "three clips").toEqual([]);
	expect(before).toBe(spanName("tone", 0, at));
	const span = spanName("", at, at + tone.seconds);
	expect(pasted?.endsWith(span), `the pasted clip, ${pasted}, ends with "${span}"`).toBe(true);
	expect(after).toBe(spanName("tone", at + tone.seconds, 2 * tone.seconds));
});

test("audio.edit-behaviours.type-label", async () => {
	const values = random("audio.edit-behaviours.type-label");
	const tone = makeTone(values);
	const start = hundredths(values, 0.1, 0.4);
	const end = hundredths(values, start + 0.1, tone.seconds - 0.1);
	const text = word(values);
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("label.type", { text });
	expect(trackNames(tool), "typing while the preference is off").toEqual(["tone"]);
	await tool.run("preferences.set", { typeToCreateALabel: true });
	await select(tool, start, end);
	await tool.run("label.type", { text });
	expect(trackNames(tool)).toEqual(["tone", "Labels 1"]);
	expect(labelSpans(tool, 1)).toEqual([spanName(text, start, end)]);
});

test("audio.edit-behaviours.solo", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	await tool.run("preferences.set", { soloButton: "simple" });
	await tool.run("track.solo", { track: 0 });
	await tool.run("track.solo", { track: 1 });
	expect(waveTrack(tool, 1).solo, "gap's Solo").toBe(true);
	expect(waveTrack(tool, 0).solo, "tone's Solo").toBe(false);
});
