import { celtMode } from "../../../shared/celt-mode.ts";
import { joinBytes } from "../../../shared/join-bytes.ts";
import { oggPage } from "../../../shared/ogg-page.ts";
import { type CeltState, encodeCeltFrame } from "./encode-celt-frame.ts";

/** What an Opus file is made with: the bit rate in kbps, the rate the audio came at, and its tags. */
export interface OpusOptions {
	bitrate: number;
	inputRate: number;
	/** Vorbis comments, such as ARTIST=Name. */
	comments: readonly string[];
}

/** The table of contents byte of a packet of one CELT-only fullband 20 ms frame (configuration 31) of one channel. */
const TOC = 31 << 3;
/** The largest a CELT frame may be, in bytes, and the least that is not taken for a lost one. */
const MAX_FRAME_BYTES = 1275;
const MIN_FRAME_BYTES = 2;
/** The packets a page holds at most: one second's worth. */
const PAGE_PACKETS = 50;
/** The page segments a page holds at most. */
const PAGE_SEGMENTS = 255;
/** The stream's serial number, the same in every file: "Suit". */
const SERIAL = 0x53756974;
const VENDOR = "Openware audio editor";

const text = (value: string) => new TextEncoder().encode(value);

/** The identification header: version 1, the channels, the samples to skip, the input rate, then the channel mapping. */
function opusHead(channels: number, inputRate: number): Uint8Array {
	const stereo = channels === 2;
	const head = new Uint8Array(stereo ? 23 : 19);
	const view = new DataView(head.buffer);
	head.set(text("OpusHead"), 0);
	head[8] = 1;
	head[9] = channels;
	view.setUint16(10, celtMode().overlap, true);
	view.setUint32(12, inputRate, true);
	if (stereo) head.set([1, 2, 0, 0, 1], 18);
	return head;
}

/** The comment header: the vendor, then each comment, each as a length and UTF-8 text. */
function opusTags(comments: readonly string[]): Uint8Array {
	const strings = [text(VENDOR), ...comments.map(text)];
	const parts = strings.map((bytes) => {
		const part = new Uint8Array(4 + bytes.length);
		new DataView(part.buffer).setUint32(0, bytes.length, true);
		part.set(bytes, 4);
		return part;
	});
	const count = new Uint8Array(4);
	new DataView(count.buffer).setUint32(0, comments.length, true);
	return joinBytes([text("OpusTags"), parts[0] ?? new Uint8Array(), count, ...parts.slice(1)]);
}

/** The size of a self-delimited frame, in one byte below 252 and two above. */
function frameLength(length: number): number[] {
	if (length < 252) return [length];
	const first = 252 + (length & 3);
	return [first, (length - first) >> 2];
}

/** The bytes of each stream's CELT frame, sharing out the frame's bytes for `bitrate` kbps less the packets' own bytes. */
function frameBytes(bitrate: number, streams: number): number {
	const perStream = Math.floor((bitrate * 1000 * 0.02) / 8 / streams);
	const own = streams === 1 ? 1 : 3;
	return Math.max(MIN_FRAME_BYTES, Math.min(MAX_FRAME_BYTES, perStream - own));
}

/** A packet of one frame per channel: each channel its own mono stream, all but the last self-delimited. */
function packet(frames: readonly Uint8Array[]): Uint8Array {
	const parts = frames.map((frame, i) => {
		const sizes = i < frames.length - 1 ? frameLength(frame.length) : [];
		return joinBytes([Uint8Array.from([TOC, ...sizes]), frame]);
	});
	return joinBytes(parts);
}

/** The audio packets, one per 20 ms, coding the channels after the pre-skip with zeros past their end. */
function audioPackets(channels: readonly Float32Array[], bitrate: number): Uint8Array[] {
	const { frame, overlap } = celtMode();
	const length = channels[0]?.length ?? 0;
	const bytes = frameBytes(bitrate, channels.length);
	const states: CeltState[] = channels.map(() => ({
		overlap: new Float64Array(overlap),
		emphasis: 0,
		codedBands: 0,
	}));
	const packets: Uint8Array[] = [];
	for (let start = 0; start < length + overlap; start += frame) {
		const frames = channels.map((samples, c) => {
			const pcm = new Float32Array(frame);
			pcm.set(samples.subarray(start, start + frame));
			return encodeCeltFrame(states[c] as CeltState, pcm, bytes);
		});
		packets.push(packet(frames));
	}
	return packets;
}

const segmentsOf = (packet: Uint8Array) => Math.floor(packet.length / 255) + 1;

/** The audio pages: whole packets, up to a second or 255 segments a page, each with the granule position it ends at. */
function audioPages(packets: readonly Uint8Array[], length: number): Uint8Array[] {
	const { frame, overlap } = celtMode();
	const pages: Uint8Array[] = [];
	let first = 0;
	while (first < packets.length) {
		let end = first;
		let segments = 0;
		while (
			end < packets.length &&
			end - first < PAGE_PACKETS &&
			segments + segmentsOf(packets[end] as Uint8Array) <= PAGE_SEGMENTS
		) {
			segments += segmentsOf(packets[end] as Uint8Array);
			end++;
		}
		const last = end === packets.length;
		const granule = last ? overlap + length : end * frame;
		pages.push(
			oggPage(packets.slice(first, end), {
				granule,
				sequence: pages.length + 2,
				flags: last ? 4 : 0,
				serial: SERIAL,
			}),
		);
		first = end;
	}
	return pages;
}

/**
 * The channels, at 48 kHz, as an Ogg Opus file: 20 ms CELT frames at a constant `bitrate` kbps,
 * mono in one stream, stereo in two mono streams (channel mapping family 1).
 */
export function encodeOpus(channels: readonly Float32Array[], options: OpusOptions): Uint8Array {
	const length = channels[0]?.length ?? 0;
	const headers = [
		oggPage([opusHead(channels.length, options.inputRate)], {
			granule: 0,
			sequence: 0,
			flags: 2,
			serial: SERIAL,
		}),
		oggPage([opusTags(options.comments)], { granule: 0, sequence: 1, flags: 0, serial: SERIAL }),
	];
	return joinBytes([...headers, ...audioPages(audioPackets(channels, options.bitrate), length)]);
}
