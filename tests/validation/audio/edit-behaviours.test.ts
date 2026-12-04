import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	detachAtSilences,
	expectNear,
	exported,
	labelSpans,
	openEditor,
	select,
	selectAll,
	setCursor,
	TOLERANCE,
	trackNames,
	waveTrack,
} from "./support.ts";

test("audio.edit-behaviours.select-all", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("preferences.set", { selectAllAudioIfSelectionRequired: true });
	await tool.run("effect.amplify", { amplification: -6 });
	expect(tool.state().problem, "no message").toBeNull();
	expectNear(peakDb(await exported(tool)), -12.04, TOLERANCE.level, "peak");
});

test("audio.edit-behaviours.move-clips", async () => {
	const tool = await openEditor("gap.wav");
	await detachAtSilences(tool);
	await tool.run("preferences.set", { editingAClipCanMoveOtherClips: true });
	await tool.run("select.clip", { track: 0, clip: 0 });
	await tool.run("edit.delete");
	expect(clipSpans(tool)).toEqual(["gap, 0.000 to 0.500 s"]);
	expectNear(lengthSeconds(await exported(tool)), 0.5, TOLERANCE.length, "length");
});

test("audio.edit-behaviours.new-clips", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("preferences.set", { alwaysPasteAudioAsNewClips: true });
	await selectAll(tool);
	await tool.run("edit.copy");
	await setCursor(tool, 0.5);
	await tool.run("edit.paste");
	const [before, pasted, after, ...more] = clipSpans(tool);
	expect(more, "three clips").toEqual([]);
	expect(before).toBe("tone, 0.000 to 0.500 s");
	expect(pasted, "the pasted clip").toMatch(/, 0\.500 to 1\.500 s$/);
	expect(after).toBe("tone, 1.500 to 2.000 s");
});

test("audio.edit-behaviours.type-label", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("preferences.set", { typeToCreateALabel: true });
	await select(tool, 0.2, 0.4);
	await tool.run("label.type", { text: "Go" });
	expect(trackNames(tool)).toEqual(["tone", "Labels 1"]);
	expect(labelSpans(tool, 1)).toEqual(["Go, 0.200 to 0.400 s"]);
});

test("audio.edit-behaviours.solo", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	await tool.run("preferences.set", { soloButton: "simple" });
	await tool.run("track.solo", { track: 0 });
	await tool.run("track.solo", { track: 1 });
	expect(waveTrack(tool, 1).solo, "gap's Solo").toBe(true);
	expect(waveTrack(tool, 0).solo, "tone's Solo").toBe(false);
});
