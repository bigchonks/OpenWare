import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
	type Audio,
	bandDb,
	clippedSamples,
	componentDb,
	correlation,
	decodeAudio,
	detectFormat,
	flacComments,
	id3TextFrames,
	integratedLoudness,
	isSilent,
	lengthSeconds,
	longestRunAtPeak,
	midiNotes,
	onsets,
	peakDb,
	risesThroughMiddle,
	rmsDb,
	sameSamples,
	strongestFrequency,
	wavInfoTags,
	windowLevelsDb,
	zeroCrossingFrequency,
} from "./index.ts";

const FIXTURES = resolve(import.meta.dirname, "../../../../product/fixtures/audio-editor-native");
const bytes = (name: string) => new Uint8Array(readFileSync(resolve(FIXTURES, name)));
const audio = (name: string) => decodeAudio(bytes(name));

describe("decoding", () => {
	it("reads the PCM fixtures with their format", async () => {
		const tone = await audio("tone.wav");
		expect([tone.format, tone.sampleRate, tone.channels.length, tone.encoding]).toEqual([
			"wav",
			44100,
			1,
			"pcm16",
		]);
		expect(lengthSeconds(tone)).toBe(1);
		const stereo = await audio("stereo.wav");
		expect(stereo.channels.length).toBe(2);
		const aiff = await audio("tone.aiff");
		expect([aiff.format, aiff.sampleRate]).toEqual(["aiff", 44100]);
		expect(sameSamples(aiff.channels[0] as Float32Array, tone.channels[0] as Float32Array)).toBe(
			true,
		);
	});

	it("decodes FLAC exactly and the lossy formats closely", async () => {
		const tone = (await audio("tone.wav")).channels[0] as Float32Array;
		const flac = await audio("tone.flac");
		expect(sameSamples(flac.channels[0] as Float32Array, tone)).toBe(true);
		for (const name of ["tone.mp3", "tone.ogg", "tone.opus"]) {
			const lossy = await audio(name);
			expect(Math.abs(lengthSeconds(lossy) - 1)).toBeLessThan(0.02);
			expect(Math.abs(zeroCrossingFrequency(lossy, "middle half") - 440)).toBeLessThan(4.4);
			expect(Math.abs(rmsDb(lossy) - -9.03)).toBeLessThan(1);
		}
		expect((await audio("tone.opus")).sampleRate).toBe(48000);
	});

	it("tells formats from their bytes and refuses text", () => {
		expect(
			["tone.wav", "tone.aiff", "tone.flac", "tone.mp3", "tone.ogg", "tone.opus"].map((name) =>
				detectFormat(bytes(name)),
			),
		).toEqual(["wav", "aiff", "flac", "mp3", "ogg-vorbis", "ogg-opus"]);
		expect(detectFormat(bytes("notes.txt"))).toBeUndefined();
	});
});

describe("measures", () => {
	it("measures level, silence and frequency", async () => {
		const gap = await audio("gap.wav");
		expect(peakDb(gap)).toBeCloseTo(-6.02, 1);
		expect(rmsDb(gap, { start: 0, end: 0.5 })).toBeCloseTo(-9.03, 1);
		expect(isSilent(gap, { start: 0.5, end: 2.5 })).toBe(true);
		expect(isSilent(gap, { start: 2.5, end: 3 })).toBe(false);
		expect(zeroCrossingFrequency(gap, { start: 0, end: 0.5 })).toBeCloseTo(440, 0);
		const stereo = await audio("stereo.wav");
		expect(peakDb(stereo, "whole", 0)).toBeCloseTo(-6.02, 1);
		expect(isSilent(stereo, "whole", 1)).toBe(true);
	});

	it("measures single frequencies and bands", async () => {
		const chord = await audio("chord.wav");
		expect(componentDb(chord, 100)).toBeCloseTo(-12.04, 1);
		expect(componentDb(chord, 5000)).toBeCloseTo(-12.04, 1);
		expect(componentDb(chord, 1000)).toBeLessThan(-60);
		expect(strongestFrequency(await audio("tone.wav"))).toBeCloseTo(440, 0);
		expect(bandDb(chord, 50, 200)).toBeGreaterThan(bandDb(chord, 1000, 2000) + 40);
	});

	it("finds clipping, runs at the peak and onsets", async () => {
		const clipped = await audio("clipped.wav");
		expect(clippedSamples(clipped)).toBeGreaterThan(20000);
		expect(longestRunAtPeak(clipped)).toBeGreaterThan(3);
		expect(longestRunAtPeak(await audio("tone.wav"))).toBeLessThan(3);
		const times = onsets(await audio("pulses.wav"));
		expect(times.map((time) => Math.round(time * 100) / 100)).toEqual([0.5, 1, 1.5, 2]);
	});

	it("follows level changes over windows", async () => {
		const tone = await audio("tone.wav");
		const levels = windowLevelsDb(tone, 0.01);
		expect(levels.length).toBe(100);
		expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(0.5);
		expect(risesThroughMiddle([0, 1, 0, 1, 0, 1])).toBe(3);
	});

	it("correlates signals with themselves and their inverse", async () => {
		const tone = (await audio("tone.wav")).channels[0] as Float32Array;
		expect(correlation(tone, tone)).toBeCloseTo(1, 6);
		expect(
			correlation(
				tone,
				tone.map((sample) => -sample),
			),
		).toBeCloseTo(-1, 6);
	});

	it("measures loudness as BS.1770 does", async () => {
		expect(integratedLoudness(await audio("tone.wav"), false)).toBeCloseTo(-9.757, 1);
		expect(integratedLoudness(await audio("noisy.wav"), false)).toBeCloseTo(-10.885, 1);
		expect(integratedLoudness(await audio("chord.wav"), false)).toBeCloseTo(-10.613, 1);
		expect(integratedLoudness(await audio("tone.wav"))).toBeCloseTo(-9.757 + 3.01, 1);
	});
});

const text = (value: string) => new TextEncoder().encode(value);
const u32le = (value: number) => new Uint8Array(new Uint32Array([value]).buffer);

function concat(...parts: Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

describe("tags and MIDI", () => {
	it("reads WAV INFO tags", () => {
		const iart = concat(text("IART"), u32le(14), text("Suite Fixtures"));
		const list = concat(text("LIST"), u32le(4 + iart.length), text("INFO"), iart);
		const wav = concat(text("RIFF"), u32le(4 + list.length), text("WAVE"), list);
		expect(wavInfoTags(wav)).toEqual({ IART: "Suite Fixtures" });
	});

	it("reads FLAC Vorbis comments", () => {
		const comment = text("ARTIST=Suite Fixtures");
		const body = concat(u32le(0), u32le(1), u32le(comment.length), comment);
		const header = new Uint8Array([0x84, 0, 0, body.length]);
		const flac = concat(
			text("fLaC"),
			new Uint8Array([0, 0, 0, 34]),
			new Uint8Array(34),
			header,
			body,
		);
		expect(flacComments(flac)).toEqual({ ARTIST: "Suite Fixtures" });
	});

	it("reads ID3v2 text frames", () => {
		const value = concat(new Uint8Array([3]), text("Suite Fixtures"));
		const frame = concat(text("TPE1"), new Uint8Array([0, 0, 0, value.length, 0, 0]), value);
		const id3 = concat(text("ID3"), new Uint8Array([4, 0, 0, 0, 0, 0, frame.length]), frame);
		expect(id3TextFrames(id3)).toEqual({ TPE1: "Suite Fixtures" });
	});

	it("reads MIDI notes in seconds", () => {
		expect(midiNotes(bytes("melody.mid"))).toEqual([
			{ note: 60, velocity: 100, start: 0, end: 0.5 },
		]);
	});
});

const u16le = (value: number) => new Uint8Array(new Uint16Array([value]).buffer);
const u16be = (value: number) => new Uint8Array([(value >> 8) & 0xff, value & 0xff]);
const u32be = (value: number) => concat(u16be(value >>> 16), u16be(value & 0xffff));

/** A WAV file of 32-bit float samples whose header gives these channels and this rate. */
function floatWav(
	samples: number[],
	header: { channels?: number; rate?: number } = {},
): Uint8Array {
	const { channels = 1, rate = 44100 } = header;
	const fmt = concat(
		u16le(3),
		u16le(channels),
		u32le(rate),
		u32le(rate * channels * 4),
		u16le(channels * 4),
		u16le(32),
	);
	const data = new Uint8Array(new Float32Array(samples).buffer);
	const body = concat(
		text("WAVE"),
		text("fmt "),
		u32le(fmt.length),
		fmt,
		text("data"),
		u32le(data.length),
		data,
	);
	return concat(text("RIFF"), u32le(body.length), body);
}

/** A 16-bit AIFF file of two silent frames whose header gives these channels and this rate. */
function aiff(channels: number, rate: Uint8Array): Uint8Array {
	const comm = concat(u16be(channels), u32be(2), u16be(16), rate);
	const ssnd = concat(u32be(0), u32be(0), new Uint8Array(4));
	const body = concat(
		text("AIFF"),
		text("COMM"),
		u32be(comm.length),
		comm,
		text("SSND"),
		u32be(ssnd.length),
		ssnd,
	);
	return concat(text("FORM"), u32be(body.length), body);
}

// 44,100 as the 80-bit float an AIFF header holds.
const RATE_44100 = new Uint8Array([0x40, 0x0e, 0xac, 0x44, 0, 0, 0, 0, 0, 0]);

function midi(track: number[]): Uint8Array {
	return concat(
		text("MThd"),
		u32be(6),
		u16be(0),
		u16be(1),
		u16be(480),
		text("MTrk"),
		u32be(track.length),
		new Uint8Array(track),
	);
}

describe("files a tool must not get past the helpers", () => {
	it("never counts a sample that is not a number as the same", async () => {
		const real = new Float32Array([0, 0.25, -0.25]);
		const broken = new Float32Array([0, Number.NaN, -0.25]);
		expect(sameSamples(broken, real)).toBe(false);
		expect(sameSamples(real, broken)).toBe(false);
		const decoded = await decodeAudio(floatWav([0, Number.NaN, -0.25]));
		expect(decoded.encoding).toBe("float32");
		expect(sameSamples(decoded.channels[0] as Float32Array, real)).toBe(false);
		expect(sameSamples(new Float32Array([0.5]), new Float32Array([0.25]), 0.25)).toBe(true);
	});

	it("refuses a header without channels or a rate", async () => {
		expect((await decodeAudio(floatWav([0.5, 0.5]))).channels[0]).toEqual(
			new Float32Array([0.5, 0.5]),
		);
		await expect(decodeAudio(floatWav([0.5, 0.5], { channels: 0 }))).rejects.toThrow("0 channels");
		await expect(decodeAudio(floatWav([0.5, 0.5], { rate: 0 }))).rejects.toThrow("0 Hz");
		expect((await decodeAudio(aiff(1, RATE_44100))).sampleRate).toBe(44100);
		await expect(decodeAudio(aiff(0, RATE_44100))).rejects.toThrow("0 channels");
		await expect(decodeAudio(aiff(0xffff, RATE_44100))).rejects.toThrow("-1 channels");
		await expect(decodeAudio(aiff(1, new Uint8Array(10)))).rejects.toThrow("0 Hz");
	});

	it("refuses a window or a loudness block shorter than one sample", () => {
		const slow = (sampleRate: number): Audio => ({
			format: "wav",
			sampleRate,
			channels: [new Float32Array(80).fill(0.5)],
		});
		expect(windowLevelsDb(slow(100), 0.01).length).toBe(80);
		expect(() => windowLevelsDb(slow(40), 0.01)).toThrow("holds no sample");
		expect(() => integratedLoudness(slow(4))).toThrow("4 Hz");
	});

	it("refuses a MIDI length of more than four bytes", () => {
		expect(midiNotes(midi([0, 0xff, 0x01, 0x81, 0x00, ...new Array(128).fill(0x20)]))).toEqual([]);
		expect(() => midiNotes(midi([0, 0xff, 0x01, 0x8f, 0xff, 0xff, 0xff, 0x78]))).toThrow(
			"longer than 4 bytes",
		);
	});
});
