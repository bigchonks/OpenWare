import { expect, test } from "vitest";
import {
	clipSpans,
	emptyEditor,
	expectSameAudio,
	exported,
	fixture,
	importAudio,
	openEditor,
	problemAfter,
	select,
	trackNames,
} from "./support.ts";

test("audio.project.round-trip", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	await select(tool, 0.25, 0.75);
	await tool.run("edit.delete");
	const before = await exported(tool);
	const saved = await tool.save({ format: "project" });
	await tool.run("file.new", { unsaved: "discard" });
	expect(trackNames(tool)).toEqual([]);
	await tool.open([saved]);
	expect(trackNames(tool)).toEqual(["tone", "gap"]);
	expect(clipSpans(tool, 0)).toEqual(["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	expect(clipSpans(tool, 1)).toEqual(["gap, 0.000 to 3.000 s"]);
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
	const tool = await emptyEditor();
	await tool.open([fixture("tone.wav")]);
	expect(trackNames(tool)).toEqual(["tone"]);
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
});
