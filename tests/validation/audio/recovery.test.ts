import { expect, test } from "vitest";
import {
	clipSpans,
	emptyEditor,
	hundredths,
	importAudio,
	makeTone,
	openFiles,
	random,
	select,
	spanName,
	trackNames,
} from "./support.ts";

test("audio.recovery.recover", async () => {
	const values = random("audio.recovery.recover");
	const tone = makeTone(values);
	const start = hundredths(values, 0.15, 0.4);
	const end = hundredths(values, start + 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("edit.delete");
	await tool.run("app.restart", { crash: true });
	expect(tool.state().recoverProjects, "the Recover projects dialog opens").toBe(true);
	await tool.run("recovery.recover");
	expect(tool.state().recoverProjects, "the dialog closes").toBe(false);
	const left = tone.seconds - (end - start);
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, start), spanName("tone", start, left)]);
});

test("audio.recovery.discard", async () => {
	const tool = await emptyEditor();
	await importAudio(tool, "tone.wav");
	await tool.run("app.restart", { crash: true });
	expect(tool.state().recoverProjects, "the Recover projects dialog opens").toBe(true);
	await tool.run("recovery.discard");
	await tool.run("app.restart", { crash: true });
	expect(trackNames(tool)).toEqual([]);
	expect(tool.state().recoverProjects, "the dialog opens the second time").toBe(false);
});
