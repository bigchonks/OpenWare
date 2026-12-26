import { type Audio, rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	clipSpans,
	decoded,
	type Editor,
	emptyEditor,
	expectNear,
	expectSameAudio,
	exported,
	fixture,
	importAudio,
	importFiles,
	makeTone,
	random,
	spanName,
	TOLERANCE,
	trackNames,
	waveTrack,
} from "./support.ts";

/** Exports the project with only the track at `index` soloed, then unsolos it. */
async function exportAlone(tool: Editor, index: number): Promise<Audio> {
	await tool.run("track.solo", { track: index, on: true });
	const audio = await exported(tool);
	await tool.run("track.solo", { track: index, on: false });
	return audio;
}

/** The 16-bit samples of a mono 16-bit WAV file such as a drawn tone's. */
const pcm16 = (wav: HeadlessFile): Int16Array =>
	new Int16Array(wav.bytes.slice(44).buffer, 0, (wav.bytes.length - 44) / 2);

/** An AIFF file of 16-bit mono samples at 44.1 kHz, as tone.aiff is made. */
function aiffFile(name: string, samples: Int16Array): HeadlessFile {
	const bytes = new Uint8Array(54 + 2 * samples.length);
	const view = new DataView(bytes.buffer);
	const ascii = (at: number, word: string) => bytes.set(new TextEncoder().encode(word), at);
	ascii(0, "FORM");
	view.setUint32(4, bytes.length - 8);
	ascii(8, "AIFFCOMM");
	view.setUint32(16, 18);
	view.setUint16(20, 1);
	view.setUint32(22, samples.length);
	view.setUint16(26, 16);
	// 44,100 as an 80-bit extended float.
	bytes.set([0x40, 0x0e, 0xac, 0x44, 0, 0, 0, 0, 0, 0], 28);
	ascii(38, "SSND");
	view.setUint32(42, 8 + 2 * samples.length);
	for (const [i, sample] of samples.entries()) view.setInt16(54 + 2 * i, sample);
	return { name, bytes };
}

/** CRC-8 (polynomial 0x07) and CRC-16 (polynomial 0x8005) of `bytes`, as FLAC frames end with. */
function crc(bytes: readonly number[], bits: 8 | 16): number {
	const [top, polynomial, mask] = bits === 8 ? [0x80, 0x07, 0xff] : [0x8000, 0x8005, 0xffff];
	let value = 0;
	for (const byte of bytes) {
		value ^= bits === 8 ? byte : byte << 8;
		for (let bit = 0; bit < 8; bit++)
			value = (value & top ? (value << 1) ^ polynomial : value << 1) & mask;
	}
	return value;
}

/**
 * A FLAC file of 16-bit mono samples at 44.1 kHz, as tone.flac holds tone.wav's samples: frames of
 * 4,096 samples stored verbatim, the last one shorter.
 */
function flacFile(name: string, samples: Int16Array): HeadlessFile {
	const info = [0x10, 0x00, 0x10, 0x00, 0, 0, 0, 0, 0, 0];
	// Sample rate (20 bits), channels - 1 (3), bits per sample - 1 (5) and total samples (36).
	const packed = (BigInt(44100) << 44n) | (15n << 36n) | BigInt(samples.length);
	for (let shift = 56n; shift >= 0n; shift -= 8n) info.push(Number((packed >> shift) & 0xffn));
	const bytes = [
		...new TextEncoder().encode("fLaC"),
		0x80,
		0,
		0,
		34,
		...info,
		...new Array(16).fill(0),
	];
	for (let at = 0, frame = 0; at < samples.length; at += 4096, frame++) {
		const block = samples.subarray(at, at + 4096);
		const full = block.length === 4096;
		const header = [0xff, 0xf8, full ? 0xc9 : 0x79, 0x08, frame];
		if (!full) header.push((block.length - 1) >> 8, (block.length - 1) & 0xff);
		header.push(crc(header, 8));
		const body = [...header, 0x02];
		for (const sample of block) body.push((sample >> 8) & 0xff, sample & 0xff);
		const check = crc(body, 16);
		bytes.push(...body, check >> 8, check & 0xff);
	}
	return { name, bytes: new Uint8Array(bytes) };
}

/** `file`, an MP3, with an ID3v2.3 tag of a title and 500 bytes of padding in front, as most MP3s have. */
function tagged(file: HeadlessFile): HeadlessFile {
	const title = new TextEncoder().encode("\0A title");
	const frame = [...new TextEncoder().encode("TIT2"), 0, 0, 0, title.length, 0, 0, ...title];
	const size = frame.length + 500;
	const header = [...new TextEncoder().encode("ID3"), 3, 0, 0, 0, 0, size >> 7, size & 0x7f];
	const padding = new Array(500).fill(0);
	return { ...file, bytes: new Uint8Array([...header, ...frame, ...padding, ...file.bytes]) };
}

test("audio.import-formats.lossless", async () => {
	const tone = makeTone(random("audio.import-formats.lossless"));
	const samples = pcm16(tone.file);
	const tool = await emptyEditor();
	await importFiles(tool, flacFile("tone.flac", samples), aiffFile("tone.aiff", samples));
	expect(trackNames(tool)).toEqual(["tone", "tone"]);
	expect(clipSpans(tool, 0)).toEqual([spanName("tone", 0, tone.seconds)]);
	expect(clipSpans(tool, 1)).toEqual([spanName("tone", 0, tone.seconds)]);
	const original = await decoded(tone.file);
	expectSameAudio(await exportAlone(tool, 0), original);
	expectSameAudio(await exportAlone(tool, 1), original);
});

test("audio.import-formats.lossy", async () => {
	const tool = await emptyEditor();
	await importAudio(tool, "tone.mp3", "tone.ogg", "tone.opus");
	await importFiles(tool, tagged(fixture("tone.mp3")));
	expect(trackNames(tool)).toEqual(["tone", "tone", "tone", "tone"]);
	for (const index of [0, 1, 2, 3]) {
		const clips = waveTrack(tool, index).clips;
		expect(clips).toHaveLength(1);
		const length = (clips[0]?.end ?? 0) - (clips[0]?.start ?? 0);
		expectNear(length, 1, TOLERANCE.aboutLength, `clip ${index} length`);
		const audio = await exportAlone(tool, index);
		const frequency = zeroCrossingFrequency(audio);
		expectNear(frequency, 440, 440 * TOLERANCE.aboutFrequency, `track ${index} frequency`);
		expectNear(rmsDb(audio), -9, TOLERANCE.aboutLevel, `track ${index} RMS`);
	}
});
