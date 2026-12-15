import { expect, test } from "vitest";
import {
	clipSpans,
	emptyEditor,
	expectSameAudio,
	exported,
	hundredths,
	importAudio,
	makeGap,
	makeTone,
	openFiles,
	problemAfter,
	random,
	select,
	spanName,
	trackNames,
} from "./support.ts";

test("audio.project.round-trip", async () => {
	const values = random("audio.project.round-trip");
	const [tone, gap] = [makeTone(values), makeGap(values)];
	const start = hundredths(values, 0.15, 0.4);
	const end = hundredths(values, start + 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file, gap.file);
	await select(tool, start, end);
	await tool.run("edit.delete");
	const before = await exported(tool);
	const saved = await tool.save({ format: "project" });
	await tool.run("file.new", { unsaved: "discard" });
	expect(trackNames(tool)).toEqual([]);
	await tool.open([saved]);
	expect(trackNames(tool)).toEqual(["tone", "gap"]);
	const left = tone.seconds - (end - start);
	expect(clipSpans(tool, 0)).toEqual([spanName("tone", 0, start), spanName("tone", start, left)]);
	expect(clipSpans(tool, 1)).toEqual([spanName("gap", 0, gap.seconds)]);
	expectSameAudio(await exported(tool), before);
});

test("audio.project.ask", async () => {
	const tool = await emptyEditor();
	await importAudio(tool, "tone.wav");
	const question = await problemAfter(tool, () => tool.run("file.new"));
	expect(question, "File > New asks first").toMatch(/save changes/i);
	expect(trackNames(tool)).toEqual(["tone"]);
	await tool.run("file.new", { unsaved: "cancel" });
	expect(trackNames(tool)).toEqual(["tone"]);
	await tool.run("file.new", { unsaved: "discard" });
	expect(trackNames(tool)).toEqual([]);
});

test("audio.project.open-audio", async () => {
	const tone = makeTone(random("audio.project.open-audio"));
	const tool = await emptyEditor();
	await tool.open([tone.file]);
	expect(trackNames(tool)).toEqual(["tone"]);
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds)]);
});
