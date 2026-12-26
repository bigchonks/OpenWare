import { flacComments, id3TextFrames, wavInfoTags } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { makeTone, openFiles, random, word } from "./support.ts";

/** A name of two made-up words, such as Kovami Fesuli. */
const name = (made: string[]): string =>
	made.map((part) => part[0]?.toUpperCase() + part.slice(1)).join(" ");

/** Whether a FLAC file's audio starts where the length of its last metadata block says that block ends. */
function audioFollowsTags(bytes: Uint8Array): boolean {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let at = 4;
	for (let last = false; !last && at + 4 <= bytes.length; ) {
		const header = view.getUint32(at);
		last = header >>> 31 === 1;
		at += 4 + (header & 0xffffff);
	}
	// Every frame of audio starts with the sync code 0xFFF8 or 0xFFF9.
	return bytes[at] === 0xff && ((bytes[at + 1] ?? 0) & 0xfe) === 0xf8;
}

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
	const mp3 = await tool.save({ format: "mp3" });
	expect(id3TextFrames(mp3.bytes).TPE1).toBe(artistName);
	// The FLAC file stays whole whatever the length of its tags, even or odd.
	for (const artist of [artistName, `${artistName}s`]) {
		await tool.run("edit.metadata", { artistName: artist });
		const flac = await tool.save({ format: "flac" });
		expect(flacComments(flac.bytes).ARTIST).toBe(artist);
		expect(audioFollowsTags(flac.bytes), "the audio follows the tags").toBe(true);
	}
});
