import { bitReader } from "./bit-reader.ts";
import { joinSamples } from "./join-samples.ts";
import { mp3Bands } from "./mp3-bands.ts";
import { type Mp3FrameHeader, mp3FrameHeader } from "./mp3-frame-header.ts";
import { type Mp3Gapless, mp3Gapless } from "./mp3-gapless.ts";
import { mp3Hybrid } from "./mp3-hybrid.ts";
import { mp3Stereo } from "./mp3-stereo.ts";
import { mp3Synthesis } from "./mp3-synthesis.ts";
import { type Mp3ScaleFactors, readMp3ScaleFactors } from "./read-mp3-scale-factors.ts";
import { type Mp3Granule, type Mp3SideInfo, readMp3SideInfo } from "./read-mp3-side-info.ts";
import { readMp3Spectrum } from "./read-mp3-spectrum.ts";
import { requantizeMp3 } from "./requantize-mp3.ts";

/** The most bytes of earlier frames that a frame's main data may start back in. */
const RESERVOIR = 511;
/** How far into the file the first frame is looked for. */
const SEARCH = 65536;

/** What decoding carries from frame to frame: each channel's filterbank memories and the bit reservoir. */
interface Mp3Decoder {
	overlaps: Float64Array[];
	synthesis: Float64Array[];
	reservoir: Uint8Array;
	/** Each channel's output, a granule at a time. */
	output: Float32Array[][];
}

/** Where the audio starts: after an ID3v2 tag, if the file has one. */
function afterId3(bytes: Uint8Array): number {
	if (new TextDecoder().decode(bytes.subarray(0, 3)) !== "ID3") return 0;
	const size = Array.from(bytes.subarray(6, 10)).reduce(
		(sum, byte) => sum * 128 + (byte & 0x7f),
		0,
	);
	return 10 + size + ((bytes[5] ?? 0) & 0x10 ? 10 : 0);
}

/** Whether a frame starts at `at` and another, of the same rate and channels, right after it. */
function framesAt(bytes: Uint8Array, at: number): Mp3FrameHeader | undefined {
	const header = mp3FrameHeader(bytes, at);
	if (header === undefined) return undefined;
	const next = mp3FrameHeader(bytes, at + header.length);
	const alone = at + header.length >= bytes.length;
	const same = next?.sampleRate === header.sampleRate && next.channels === header.channels;
	return alone || same ? header : undefined;
}

/** The first frame at or after `from`. */
function firstFrame(bytes: Uint8Array, from: number): number {
	for (let at = from; at < Math.min(bytes.length, from + SEARCH); at++) {
		if (framesAt(bytes, at) !== undefined) return at;
	}
	throw new Error("The file holds no MPEG audio frames.");
}

/** The frame's main data appended to the reservoir, keeping only what later frames may reach back to. */
function fill(decoder: Mp3Decoder, main: Uint8Array): number {
	const kept = decoder.reservoir.subarray(Math.max(0, decoder.reservoir.length - RESERVOIR));
	decoder.reservoir = new Uint8Array(kept.length + main.length);
	decoder.reservoir.set(kept, 0);
	decoder.reservoir.set(main, kept.length);
	return kept.length;
}

/** Reads one channel's scale factors and spectrum from the main data, and requantises it. */
function readChannel(context: FrameContext, granule: number, channel: number): Float64Array {
	const { header, side, reader, factors } = context;
	const info = side.granules[granule]?.[channel] as Mp3Granule;
	const bands = mp3Bands(header.rateIndex);
	const end = reader.position + info.part23Length;
	const scaleContext = {
		granule: info,
		previous: granule === 1 ? factors[channel] : undefined,
		shared: side.shared[channel],
		intensity: channel === 1 && header.mode === 1 && (header.modeExtension & 1) === 1,
	};
	const read = readMp3ScaleFactors(reader, scaleContext, header.granules === 2);
	factors[channel] = read;
	const { values } = readMp3Spectrum(reader, info, bands, end);
	return requantizeMp3(values, { granule: info, factors: read, bands });
}

/** Undoes joint stereo with the right channel's coding, when the granule has a right channel. */
function jointStereo(context: FrameContext, granule: number, spectra: Float64Array[]): void {
	const right = context.side.granules[granule]?.[1];
	const factors = context.factors[1];
	if (right === undefined || factors === undefined) return;
	const bands = mp3Bands(context.header.rateIndex);
	mp3Stereo(spectra, { header: context.header, granule: right, factors, bands });
}

/** Runs a channel's spectrum through the hybrid and synthesis filterbanks into its output. */
function synthesise(
	decoder: Mp3Decoder,
	info: Mp3Granule,
	xr: Float64Array,
	channel: number,
): void {
	const samples = mp3Hybrid(xr, info, decoder.overlaps[channel] ?? new Float64Array(576));
	decoder.output[channel]?.push(
		mp3Synthesis(samples, decoder.synthesis[channel] ?? new Float64Array(1024)),
	);
}

/** Decodes one granule's channels from the main data reader, then joint stereo, then the filterbanks. */
function decodeGranule(context: FrameContext, granule: number): void {
	const infos = context.side.granules[granule] ?? [];
	const spectra = infos.map((_, channel) => readChannel(context, granule, channel));
	jointStereo(context, granule, spectra);
	infos.forEach((info, channel) => {
		synthesise(context.decoder, info, spectra[channel] as Float64Array, channel);
	});
}

/** What decoding the granules of one frame shares. */
interface FrameContext {
	header: Mp3FrameHeader;
	side: Mp3SideInfo;
	reader: ReturnType<typeof bitReader>;
	decoder: Mp3Decoder;
	factors: (Mp3ScaleFactors | undefined)[];
}

/** Decodes the frame at `at`, or adds its silence when its main data starts before the reservoir does. */
function decodeFrame(bytes: Uint8Array, at: number, header: Mp3FrameHeader, decoder: Mp3Decoder) {
	const sideReader = bitReader(bytes, at + 4 + (header.protected ? 2 : 0));
	const side = readMp3SideInfo(sideReader, header);
	const before = fill(decoder, bytes.subarray(sideReader.position / 8, at + header.length));
	if (side.mainDataBegin > before) {
		for (const output of decoder.output) output.push(new Float32Array(576 * header.granules));
		return;
	}
	const reader = bitReader(decoder.reservoir, before - side.mainDataBegin);
	const context = { header, side, reader, decoder, factors: [] };
	for (let granule = 0; granule < header.granules; granule++) decodeGranule(context, granule);
}

/** Joins each channel's granules, dropping the gapless delay at the start and padding at the end. */
function joined(decoder: Mp3Decoder, gapless: Mp3Gapless | undefined): Float32Array[] {
	return decoder.output.map((granules) => {
		const all = joinSamples(granules);
		if (gapless === undefined) return all;
		const end = Math.max(gapless.delay, all.length - gapless.padding);
		return all.slice(gapless.delay, end);
	});
}

/**
 * The audio of an MP3 file: MPEG-1, 2 or 2.5 Layer III frames, decoded granule by granule, with
 * the encoder's delay and padding dropped as its Xing or Info frame gives them. Yields the share
 * of the file decoded after each frame.
 */
export function* decodeMp3(
	bytes: Uint8Array,
): Generator<number, { sampleRate: number; channels: Float32Array[] }, void> {
	let at = firstFrame(bytes, afterId3(bytes));
	const first = mp3FrameHeader(bytes, at) as Mp3FrameHeader;
	const gapless = mp3Gapless(bytes, at, first);
	if (gapless !== undefined) at += first.length;
	const channels = first.channels;
	const decoder: Mp3Decoder = {
		overlaps: Array.from({ length: channels }, () => new Float64Array(576)),
		synthesis: Array.from({ length: channels }, () => new Float64Array(1024)),
		reservoir: new Uint8Array(),
		output: Array.from({ length: channels }, () => []),
	};
	for (
		let header = mp3FrameHeader(bytes, at);
		header !== undefined;
		header = mp3FrameHeader(bytes, at)
	) {
		if (header.channels !== channels || at + header.length > bytes.length) break;
		decodeFrame(bytes, at, header, decoder);
		at += header.length;
		yield at / bytes.length;
	}
	return { sampleRate: first.sampleRate, channels: joined(decoder, gapless) };
}
