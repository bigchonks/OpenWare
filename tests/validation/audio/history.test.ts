import { lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	type Editor,
	expectNear,
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	select,
	TOLERANCE,
} from "./support.ts";

/** Selects a time range on the first track and deletes it. */
async function deleteTime(tool: Editor, start: number, end: number): Promise<void> {
	await select(tool, start, end);
	await tool.run("edit.delete");
}

/** The name of the history step at `offset` from the current one. */
function stepName(tool: Editor, offset: number): string | undefined {
	const { steps, current } = tool.state().history;
	return steps[current + offset]?.name;
}

test("audio.history.undo", async () => {
	const tool = await openEditor("tone.wav");
	await deleteTime(tool, 0.25, 0.75);
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	await tool.run("history.undo");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
	expectSameAudio(await exported(tool), await fixtureAudio("tone.wav"));
});

test("audio.history.redo", async () => {
	const tool = await openEditor("tone.wav");
	await deleteTime(tool, 0.25, 0.75);
	await tool.run("history.undo");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
	await tool.run("history.redo");
	expectNear(lengthSeconds(await exported(tool)), 0.5, TOLERANCE.length, "length");
});

test("audio.history.names", async () => {
	const tool = await openEditor("tone.wav");
	await deleteTime(tool, 0.25, 0.75);
	expect(stepName(tool, 0), "the step Undo undoes").toBe("Delete");
	await tool.run("history.undo");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
	expect(stepName(tool, 1), "the step Redo redoes").toBe("Delete");
});

test("audio.history.jump", async () => {
	const tool = await openEditor("tone.wav");
	await deleteTime(tool, 0, 0.1);
	await deleteTime(tool, 0, 0.1);
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.800 s"]);
	const last = tool.state().history.steps.length - 1;
	expect(tool.state().history.current).toBe(last);
	await tool.run("history.go", { step: last - 2 });
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
	await tool.run("history.go", { step: last });
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.800 s"]);
});
