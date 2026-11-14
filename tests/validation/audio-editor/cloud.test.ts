import { expect, test } from "vitest";
import type { AudioCloudFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import { clipSpans, openEditor, select, trackNames } from "../audio/support.ts";

// The headless session runs without the platform, so it has no signed-in person: it keeps a cloud
// storage of its own, as file.save-to-cloud describes, which this round trip uses.

test("audio.cloud.round-trip", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.25, 0.75);
	await tool.run("edit.delete");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	const saved = (await tool.run("file.save-to-cloud")) as AudioCloudFile;
	expect(saved.name, "the cloud file").toMatch(/\.audioproj$/);
	await tool.run("file.new", { unsaved: "discard" });
	expect(trackNames(tool)).toEqual([]);
	await tool.run("file.open-from-cloud", { id: saved.id });
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
});
