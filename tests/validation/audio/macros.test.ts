import { decodeAudio, isSilent, lengthSeconds, peakDb, sameSamples } from "@openware/e2e/audio";
import { zipEntries } from "@openware/e2e/documents";
import { expect, test } from "vitest";
import {
	type Editor,
	emptyEditor,
	expectNear,
	exported,
	fixture,
	fixtureAudio,
	openEditor,
	TOLERANCE,
	trackNames,
} from "./support.ts";

/** The index of the macro named `name` in the Macro Manager's list. */
function macro(tool: Editor, name: string): number {
	const index = tool.state().macros.indexOf(name);
	if (index < 0) throw new Error(`the Macro Manager lists no ${name}`);
	return index;
}

test("audio.macros.fade-ends", async () => {
	const tool = await openEditor("gap.wav");
	await tool.run("tools.apply-macro", { macro: macro(tool, "Fade Ends") });
	const audio = await exported(tool);
	const end = lengthSeconds(audio);
	expectNear(end, 3, TOLERANCE.length, "length");
	expect(peakDb(audio, { start: 0, end: 0.05 }), "first 50 ms peak").toBeLessThan(-25);
	expect(peakDb(audio, { start: end - 0.05, end }), "last 50 ms peak").toBeLessThan(-25);
	expect(isSilent(audio, { start: 2, end: 2.5 }), "2.0 to 2.5 s is silent").toBe(true);
	// A file wiped to silence would meet every level above, so the tones must still be there.
	expect(isSilent(audio, { start: 0.05, end: 0.5 }), "0.05 to 0.5 s is silent").toBe(false);
	expect(
		isSilent(audio, { start: 2.5, end: end - 0.05 }),
		"2.5 s to 50 ms before the end is silent",
	).toBe(false);
});

test("audio.macros.new", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("macro.save", { name: "Flip", steps: [{ command: "effect.invert", args: {} }] });
	await tool.run("tools.apply-macro", { macro: macro(tool, "Flip") });
	const audio = await exported(tool);
	const tone = await fixtureAudio("tone.wav");
	const negative = (tone.channels[0] ?? new Float32Array()).map((sample) => -sample);
	expect(sameSamples(audio.channels[0] ?? new Float32Array(), negative), "negated").toBe(true);
});

test("audio.macros.files", async () => {
	const tool = await emptyEditor();
	await tool.run("macro.files", {
		macro: macro(tool, "MP3 Conversion"),
		files: [fixture("tone.wav"), fixture("gap.wav")],
	});
	expect(trackNames(tool), "the open project is unchanged").toEqual([]);
	const files = zipEntries((await tool.save({ format: "macro-files" })).bytes);
	const names = files.map((entry) => entry.name.split("/").pop() ?? entry.name);
	expect(names.sort()).toEqual(["gap.mp3", "tone.mp3"]);
	for (const entry of files) {
		const audio = await decodeAudio(entry.bytes);
		expect(audio.format, `${entry.name} format`).toBe("mp3");
		expectNear(peakDb(audio), -1, TOLERANCE.aboutLevel, `${entry.name} peak`);
	}
});
