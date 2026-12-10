import { celtMode } from "../../../shared/celt-mode.ts";
import { type CeltDecoderState, celtDecoderState } from "./celt-decoder-state.ts";
import { decodeCeltFrame } from "./decode-celt-frame.ts";
import { joinSamples } from "./join-samples.ts";
import { type OggPacket, oggPackets } from "./ogg-packets.ts";
import { readOpusPacket } from "./read-opus-packet.ts";

/** Opus always decodes at 48 kHz. */
const RATE = 48000;
/** The bands CELT codes at each bandwidth a configuration gives: narrow, wide, super-wide and full. */
const END_BANDS = [13, 17, 19, 21];

/** What the identification header says: the channels, the samples to skip, the gain in dB, and how streams make channels. */
interface OpusHead {
	channels: number;
	preSkip: number;
	gain: number;
	streams: number;
	coupled: number;
	/** For each output channel, the decoded channel it takes, 255 for silence. */
	mapping: number[];
}

/** The streams of channel mapping family 0: one, coupled for two channels. */
function simpleMapping(channels: number): Pick<OpusHead, "streams" | "coupled" | "mapping"> {
	return { streams: 1, coupled: channels - 1, mapping: channels === 2 ? [0, 1] : [0] };
}

/** The streams of a channel mapping table: the stream count, the coupled ones, and each channel's decoded channel. */
function readMapping(
	packet: Uint8Array,
	channels: number,
): Pick<OpusHead, "streams" | "coupled" | "mapping"> {
	if (packet.length < 21 + channels) throw new Error("The Opus channel mapping is cut short.");
	const [streams = 0, coupled = 0] = packet.subarray(19, 21);
	if (streams === 0 || coupled > streams) throw new Error("The Opus channel mapping is damaged.");
	return { streams, coupled, mapping: Array.from(packet.subarray(21, 21 + channels)) };
}

/** The identification header, "OpusHead", with channel mapping family 0 or 1. */
function readHead(packet: Uint8Array | undefined): OpusHead {
	const text = packet === undefined ? "" : new TextDecoder().decode(packet.subarray(0, 8));
	if (packet === undefined || text !== "OpusHead" || packet.length < 19)
		throw new Error("The Ogg stream holds no Opus header.");
	const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
	const channels = view.getUint8(9);
	if ((view.getUint8(8) & 0xf0) !== 0 || channels === 0)
		throw new Error("The Opus header's version is not known.");
	const base = { channels, preSkip: view.getUint16(10, true), gain: view.getInt16(16, true) / 256 };
	const simple = view.getUint8(18) === 0 && channels <= 2;
	return { ...base, ...(simple ? simpleMapping(channels) : readMapping(packet, channels)) };
}

/** The frame's CELT layout from its table of contents byte; SILK and hybrid frames cannot be read. */
function layoutOf(toc: number) {
	const configuration = toc >> 3;
	if (configuration < 16)
		throw new Error("Opus audio coded with SILK cannot be read; only CELT can.");
	return {
		lm: configuration & 3,
		end: END_BANDS[(configuration - 16) >> 2] ?? 21,
		channels: toc & 4 ? 2 : 1,
	};
}

/** Decodes one stream's packet, appending each frame's samples to the stream's channels. */
function decodeStream(
	state: CeltDecoderState,
	packet: { toc: number; frames: Uint8Array[] },
	output: Float32Array[][],
): void {
	const layout = layoutOf(packet.toc);
	for (const frame of packet.frames) {
		decodeCeltFrame(state, frame, layout).forEach((samples, channel) => {
			output[channel]?.push(samples);
		});
	}
}

/** Decodes every audio packet: each holds a packet of each stream, all but the last self-delimited; yields the share of the packets decoded. */
function* decodeAll(
	packets: OggPacket[],
	head: OpusHead,
): Generator<number, Float32Array[][][], void> {
	const { overlap } = celtMode();
	const states = Array.from({ length: head.streams }, (_, stream) =>
		celtDecoderState(stream < head.coupled ? 2 : 1, overlap),
	);
	const outputs = states.map((state) =>
		Array.from({ length: state.channels }, (): Float32Array[] => []),
	);
	const audio = packets.slice(2);
	for (const [index, packet] of audio.entries()) {
		yield index / audio.length;
		let at = 0;
		states.forEach((state, stream) => {
			const part = readOpusPacket(packet.data.subarray(at), stream < head.streams - 1);
			at += part.length;
			decodeStream(state, part, outputs[stream] ?? []);
		});
	}
	return outputs;
}

/** Joins the parts of a channel, dropping `skip` samples from the start and keeping `total`, scaled by `gain`. */
function joined(parts: Float32Array[], [skip, total, gain]: number[]): Float32Array {
	const kept = joinSamples(parts).slice(skip, (skip ?? 0) + (total ?? 0));
	return gain === 1 ? kept : kept.map((value) => value * (gain ?? 1));
}

/** The decoded channel output channel `index` takes: a coupled stream's left or right, or an uncoupled stream's only channel. */
function sourceOf(head: OpusHead, outputs: Float32Array[][][], index: number): Float32Array[] {
	const source = head.mapping[index] ?? 255;
	if (source === 255) return [];
	const stream = source < 2 * head.coupled ? source >> 1 : source - head.coupled;
	const channel = source < 2 * head.coupled ? source & 1 : 0;
	return outputs[stream]?.[channel] ?? [];
}

/**
 * The audio of an Ogg Opus file at 48 kHz: every stream's CELT frames decoded, the channels mapped
 * as its header says, the pre-skip dropped, the end cut at the last page's granule position and
 * the header's output gain applied. Yields the share of the packets decoded.
 */
export function* decodeOpus(
	bytes: Uint8Array,
): Generator<number, { sampleRate: number; channels: Float32Array[] }, void> {
	const packets = oggPackets(bytes);
	const head = readHead(packets[0]?.data);
	const outputs = yield* decodeAll(packets, head);
	const decoded = (outputs[0]?.[0] ?? []).reduce((sum, part) => sum + part.length, 0);
	const last = [...packets].reverse().find((packet) => packet.granule >= 0)?.granule ?? decoded;
	const total = Math.max(0, Math.min(decoded, last) - head.preSkip);
	const gain = 10 ** (head.gain / 20);
	const channels = Array.from({ length: head.channels }, (_, index) => {
		const parts = sourceOf(head, outputs, index);
		return parts.length === 0
			? new Float32Array(total)
			: joined(parts, [head.preSkip, total, gain]);
	});
	return { sampleRate: RATE, channels };
}
