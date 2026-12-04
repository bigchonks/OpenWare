import { flacComments, id3TextFrames, wavInfoTags } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { openEditor } from "./support.ts";

test("audio.metadata.wav", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("edit.metadata", { artistName: "Suite Fixtures", trackTitle: "Tone" });
	const tags = wavInfoTags((await tool.save()).bytes);
	expect(tags.IART).toBe("Suite Fixtures");
	expect(tags.INAM).toBe("Tone");
});

test("audio.metadata.formats", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("edit.metadata", { artistName: "Suite Fixtures" });
	const flac = await tool.save({ format: "flac" });
	const mp3 = await tool.save({ format: "mp3" });
	expect(flacComments(flac.bytes).ARTIST).toBe("Suite Fixtures");
	expect(id3TextFrames(mp3.bytes).TPE1).toBe("Suite Fixtures");
});
