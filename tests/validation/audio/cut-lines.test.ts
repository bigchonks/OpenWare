import { lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	type Editor,
	expectNear,
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	select,
	TOLERANCE,
	waveTrack,
} from "./support.ts";

/** tone.wav with Enable cut lines checked and 0.25 to 0.75 s cut. */
async function toneCut(): Promise<Editor> {
	const tool = await openEditor("tone.wav");
	await tool.run("preferences.set", { enableCutLines: true });
	await select(tool, 0.25, 0.75);
	await tool.run("edit.cut");
	return tool;
}

const cutLines = (tool: Editor): string[] => waveTrack(tool).cutLines.map((at) => at.toFixed(3));

test("audio.cut-lines.restore", async () => {
	const tool = await toneCut();
	expect(cutLines(tool), "the cut line").toEqual(["0.250"]);
	const end = Math.max(0, ...waveTrack(tool).clips.map((clip) => clip.end));
	expectNear(end, 0.5, TOLERANCE.time, "the track's end");
	await tool.run("cut-line.restore", { track: 0, line: 0 });
	expectSameAudio(await exported(tool), await fixtureAudio("tone.wav"));
});

test("audio.cut-lines.remove", async () => {
	const tool = await toneCut();
	expect(cutLines(tool), "the cut line").toEqual(["0.250"]);
	await tool.run("cut-line.remove", { track: 0, line: 0 });
	expect(cutLines(tool), "the cut lines left").toEqual([]);
	expectNear(lengthSeconds(await exported(tool)), 0.5, TOLERANCE.length, "length");
});
