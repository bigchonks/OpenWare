import { decodeAudio, isSilent, lengthSeconds, peakDb, sameSamples } from "@openware/e2e/audio";
import { zipEntries } from "@openware/e2e/documents";
import { expect, test } from "vitest";
import {
	decoded,
	type Editor,
	emptyEditor,
	expectNear,
	exported,
	hundredths,
	makeGap,
	makeTone,
	openFiles,
	RATE,
	random,
	select,
	TOLERANCE,
	trackNames,
	word,
} from "./support.ts";

/** The index of the macro named `name` in the Macro Manager's list. */
function macro(tool: Editor, name: string): number {
	const index = tool.state().macros.indexOf(name);
	if (index < 0) throw new Error(`the Macro Manager lists no ${name}`);
	return index;
}

test("audio.macros.fade-ends", async () => {
	const gap = makeGap(random("audio.macros.fade-ends"));
	const tool = await openFiles(gap.file);
	await tool.run("tools.apply-macro", { macro: macro(tool, "Fade Ends") });
	const audio = await exported(tool);
	const end = lengthSeconds(audio);
	expectNear(end, gap.seconds, TOLERANCE.length, "length");
	expect(peakDb(audio, { start: 0, end: 0.05 }), "first 50 ms peak").toBeLessThan(-25);
	expect(peakDb(audio, { start: end - 0.05, end }), "last 50 ms peak").toBeLessThan(-25);
	const quiet = { start: gap.resumes - 0.5, end: gap.resumes };
	expect(isSilent(audio, quiet), "the half second before the second tone is silent").toBe(true);
	// A file wiped to silence would meet every level above, so the tones must still be there.
	const first = { start: 0.05, end: gap.ends };
	expect(isSilent(audio, first), "the first tone after 50 ms is silent").toBe(false);
	const second = { start: gap.resumes, end: end - 0.05 };
	expect(isSilent(audio, second), "the second tone to 50 ms before the end is silent").toBe(false);
});

test("audio.macros.new", async () => {
	const values = random("audio.macros.new");
	const tone = makeTone(values);
	const name = word(values);
	const tool = await openFiles(tone.file);
	await tool.run("macro.save", { name, steps: [{ command: "effect.invert", args: {} }] });
	await tool.run("tools.apply-macro", { macro: macro(tool, name) });
	const audio = await exported(tool);
	const original = await decoded(tone.file);
	const negative = (original.channels[0] ?? new Float32Array()).map((sample) => -sample);
	expect(sameSamples(audio.channels[0] ?? new Float32Array(), negative), "negated").toBe(true);

	// With some audio selected, the step acts on that alone: applied again, it turns it back.
	const cut = hundredths(values, 0.3, tone.seconds - 0.3);
	await select(tool, 0, cut);
	await tool.run("tools.apply-macro", { macro: macro(tool, name) });
	const again = (await exported(tool)).channels[0] ?? new Float32Array();
	const expected = negative.map((sample, i) => (i < Math.round(cut * RATE) ? -sample : sample));
	expect(sameSamples(again, expected), "only the selection negated").toBe(true);
});

test("audio.macros.files", async () => {
	const values = random("audio.macros.files");
	const names = [word(values)];
	names.push(word(values, names));
	const files = [
		makeTone(values, {}, `${names[0]}.wav`).file,
		{ ...makeGap(values).file, name: `${names[1]}.wav` },
	];
	const tool = await emptyEditor();
	await tool.run("macro.files", { macro: macro(tool, "MP3 Conversion"), files });
	expect(trackNames(tool), "the open project is unchanged").toEqual([]);
	const entries = zipEntries((await tool.save({ format: "macro-files" })).bytes);
	const saved = entries.map((entry) => entry.name.split("/").pop() ?? entry.name);
	expect(saved.sort()).toEqual(names.map((name) => `${name}.mp3`).sort());
	for (const entry of entries) {
		const audio = await decodeAudio(entry.bytes);
		expect(audio.format, `${entry.name} format`).toBe("mp3");
		expectNear(peakDb(audio), -1, TOLERANCE.aboutLevel, `${entry.name} peak`);
	}
});
