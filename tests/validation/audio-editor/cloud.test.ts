import { expect, test } from "vitest";
import type { AudioCloudFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	clipSpans,
	hundredths,
	makeTone,
	openFiles,
	random,
	select,
	spanName,
	trackNames,
} from "../audio/support.ts";

// The headless session runs without the platform, so it has no signed-in person: it keeps a cloud
// storage of its own, as file.save-to-cloud describes, which this round trip uses.

test("audio.cloud.round-trip", async () => {
	const values = random("audio.cloud.round-trip");
	const tone = makeTone(values);
	const start = hundredths(values, 0.15, 0.4);
	const end = hundredths(values, start + 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("edit.delete");
	const left = tone.seconds - (end - start);
	const spans = [spanName("tone", 0, start), spanName("tone", start, left)];
	expect(clipSpans(tool)).toEqual(spans);
	const saved = (await tool.run("file.save-to-cloud")) as AudioCloudFile;
	expect(saved.name, "the cloud file").toMatch(/\.audioproj$/);
	await tool.run("file.new", { unsaved: "discard" });
	expect(trackNames(tool)).toEqual([]);
	await tool.run("file.open-from-cloud", { id: saved.id });
	expect(clipSpans(tool)).toEqual(spans);
});
