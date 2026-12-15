import { lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	clipSpans,
	decoded,
	type Editor,
	expectNear,
	expectSameAudio,
	exported,
	hundredths,
	makeTone,
	openFiles,
	random,
	select,
	spanName,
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

/** A stretch of a tone `seconds` long drawn from `values`, ending at least 0.2 s before its end. */
function middle(values: Random, seconds: number): [number, number] {
	const start = hundredths(values, 0.15, 0.4);
	return [start, hundredths(values, start + 0.2, seconds - 0.2)];
}

test("audio.history.undo", async () => {
	const values = random("audio.history.undo");
	const tone = makeTone(values);
	const [start, end] = middle(values, tone.seconds);
	const tool = await openFiles(tone.file);
	await deleteTime(tool, start, end);
	const left = tone.seconds - (end - start);
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, start), spanName("tone", start, left)]);
	await tool.run("history.undo");
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds)]);
	expectSameAudio(await exported(tool), await decoded(tone.file));
});

test("audio.history.redo", async () => {
	const values = random("audio.history.redo");
	const tone = makeTone(values);
	const [start, end] = middle(values, tone.seconds);
	const tool = await openFiles(tone.file);
	await deleteTime(tool, start, end);
	await tool.run("history.undo");
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds)]);
	await tool.run("history.redo");
	const left = tone.seconds - (end - start);
	expectNear(lengthSeconds(await exported(tool)), left, TOLERANCE.length, "length");
});

test("audio.history.names", async () => {
	const values = random("audio.history.names");
	const tone = makeTone(values);
	const [start, end] = middle(values, tone.seconds);
	const tool = await openFiles(tone.file);
	await deleteTime(tool, start, end);
	expect(stepName(tool, 0), "the step Undo undoes").toBe("Delete");
	await tool.run("history.undo");
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds)]);
	expect(stepName(tool, 1), "the step Redo redoes").toBe("Delete");
});

test("audio.history.jump", async () => {
	const values = random("audio.history.jump");
	const tone = makeTone(values);
	const cut = hundredths(values, 0.05, 0.2);
	const tool = await openFiles(tone.file);
	await deleteTime(tool, 0, cut);
	await deleteTime(tool, 0, cut);
	const left = spanName("tone", 0, tone.seconds - 2 * cut);
	expect(clipSpans(tool)).toEqual([left]);
	const last = tool.state().history.steps.length - 1;
	expect(tool.state().history.current).toBe(last);
	await tool.run("history.go", { step: last - 2 });
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds)]);
	await tool.run("history.go", { step: last });
	expect(clipSpans(tool)).toEqual([left]);
});
