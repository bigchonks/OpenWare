import { expect, test } from "vitest";
import { clipSpans, emptyEditor, importAudio, openEditor, select, trackNames } from "./support.ts";

test("audio.recovery.recover", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.25, 0.75);
	await tool.run("edit.delete");
	await tool.run("app.restart", { crash: true });
	expect(tool.state().recoverProjects, "the Recover projects dialog opens").toBe(true);
	await tool.run("recovery.recover");
	expect(tool.state().recoverProjects, "the dialog closes").toBe(false);
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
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
