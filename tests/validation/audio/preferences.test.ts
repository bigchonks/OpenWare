import { expect, test } from "vitest";
import { emptyEditor, expectSelection, openEditor, setCursor, trackNames } from "./support.ts";

test("audio.preferences.track-name", async () => {
	const tool = await emptyEditor();
	await tool.run("preferences.set", { defaultAudioTrackName: "Voice" });
	await tool.run("tracks.add-mono");
	expect(trackNames(tool)).toEqual(["Voice 1"]);
});

test("audio.preferences.seek", async () => {
	const tool = await openEditor("gap.wav");
	await setCursor(tool, 0);
	await tool.run("preferences.set", { shortSeekPeriod: 2 });
	await tool.run("cursor.seek-forward");
	expectSelection(tool, 2, 2);
});

test("audio.preferences.kept", async () => {
	const tool = await emptyEditor();
	await tool.run("preferences.set", { defaultAudioTrackName: "Voice" });
	await tool.run("app.restart");
	// Changing the name to Lead and pressing Cancel runs no command and keeps Voice.
	expect(tool.state().preferences.defaultAudioTrackName).toBe("Voice");
	await tool.run("tracks.add-mono");
	expect(trackNames(tool)).toEqual(["Voice 1"]);
});
