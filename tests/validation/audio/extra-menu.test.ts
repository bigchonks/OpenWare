import { decodeAudio, detectFormat, lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { emptyEditor, expectNear, openEditor, TOLERANCE } from "./support.ts";

test("audio.extra-menu.show", async () => {
	const tool = await emptyEditor();
	expect(tool.state().preferences.showExtraMenus, "Extra Menus before").toBe(false);
	await tool.run("view.extra-menus");
	expect(tool.state().preferences.showExtraMenus, "Extra Menus after").toBe(true);
});

test("audio.extra-menu.export", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("view.extra-menus", { on: true });
	// Export as FLAC opens Export Audio with FLAC chosen, whose Export saves as save() does.
	const file = await tool.save({ format: "flac" });
	expect(detectFormat(file.bytes)).toBe("flac");
	expectNear(lengthSeconds(await decodeAudio(file.bytes)), 1, TOLERANCE.length, "length");
});
