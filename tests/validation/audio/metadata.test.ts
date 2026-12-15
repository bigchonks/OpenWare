import { flacComments, id3TextFrames, wavInfoTags } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { makeTone, openFiles, random, word } from "./support.ts";

/** A name of two made-up words, such as Kovami Fesuli. */
const name = (made: string[]): string =>
	made.map((part) => part[0]?.toUpperCase() + part.slice(1)).join(" ");

test("audio.metadata.wav", async () => {
	const values = random("audio.metadata.wav");
	const tone = makeTone(values);
	const [artistName, trackTitle] = [name([word(values), word(values)]), name([word(values)])];
	const tool = await openFiles(tone.file);
	await tool.run("edit.metadata", { artistName, trackTitle });
	const tags = wavInfoTags((await tool.save()).bytes);
	expect(tags.IART).toBe(artistName);
	expect(tags.INAM).toBe(trackTitle);
});

test("audio.metadata.formats", async () => {
	const values = random("audio.metadata.formats");
	const tone = makeTone(values);
	const artistName = name([word(values), word(values)]);
	const tool = await openFiles(tone.file);
	await tool.run("edit.metadata", { artistName });
	const flac = await tool.save({ format: "flac" });
	const mp3 = await tool.save({ format: "mp3" });
	expect(flacComments(flac.bytes).ARTIST).toBe(artistName);
	expect(id3TextFrames(mp3.bytes).TPE1).toBe(artistName);
});
