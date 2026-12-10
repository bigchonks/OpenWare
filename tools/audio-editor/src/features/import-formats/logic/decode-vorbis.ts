import { inverseMdct } from "./inverse-mdct.ts";
import { joinSamples } from "./join-samples.ts";
import { type LsbReader, lsbReader } from "./lsb-reader.ts";
import { type OggPacket, oggPackets } from "./ogg-packets.ts";
import { readVorbisSetup, type VorbisMapping, type VorbisSetup } from "./read-vorbis-setup.ts";

/** What the identification and setup headers say of a stream. */
interface VorbisStream {
	channels: number;
	sampleRate: number;
	/** The short and long block sizes. */
	blocksizes: [number, number];
	setup: VorbisSetup;
}

/** One decoded packet: each channel's windowed block of `size` samples. */
interface Block {
	size: number;
	samples: Float64Array[];
}

/** The number of bits needed to hold `value`. */
const ilog = (value: number) => (value <= 0 ? 0 : Math.floor(Math.log2(value)) + 1);

/** Whether a header packet of `type` starts `packet`: the type, then "vorbis". */
function isHeader(packet: Uint8Array | undefined, type: number): boolean {
	return packet?.[0] === type && new TextDecoder().decode(packet.subarray(1, 7)) === "vorbis";
}

/** The stream's channels, rate and block sizes, from the identification header. */
function identification(packet: Uint8Array) {
	const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
	const channels = view.getUint8(11);
	const sampleRate = view.getUint32(12, true);
	const sizes = view.getUint8(28);
	const blocksizes: [number, number] = [1 << (sizes & 15), 1 << (sizes >> 4)];
	const valid = blocksizes[0] >= 64 && blocksizes[0] <= blocksizes[1] && blocksizes[1] <= 8192;
	if (view.getUint32(7, true) !== 0 || channels === 0 || !valid)
		throw new Error("The Vorbis identification header is damaged.");
	return { channels, sampleRate, blocksizes };
}

/** The headers of the stream: identification, comment (skipped) and setup. */
function readStream(packets: OggPacket[]): VorbisStream {
	const [first, comment, setup] = packets.map((packet) => packet.data);
	if (!isHeader(first, 1) || !isHeader(comment, 3) || !isHeader(setup, 5))
		throw new Error("The Ogg stream holds no Vorbis headers.");
	const stream = identification(first as Uint8Array);
	const reader = lsbReader(setup as Uint8Array);
	reader.bits(56);
	return { ...stream, setup: readVorbisSetup(reader, stream.channels) };
}

/** The slope of the Vorbis window at `i` of `n`: sin(π/2 · sin²((i + ½)/n · π/2)). */
const slope = (i: number, n: number) =>
	Math.sin((Math.PI / 2) * Math.sin(((i + 0.5) / n) * (Math.PI / 2)) ** 2);

/** The windows worked out so far, by block size and the sizes of the blocks around it. */
const WINDOWS = new Map<string, Float64Array>();

/** The window of a block of `n` samples between neighbours of the given sizes, worked out once. */
function blockWindow(n: number, [previous = n, next = n]: number[]): Float64Array {
	const key = `${n}:${previous}:${next}`;
	const known = WINDOWS.get(key);
	if (known !== undefined) return known;
	const window = shapedWindow(n, [previous, next]);
	WINDOWS.set(key, window);
	return window;
}

/** The window of a block of `n` samples, its slopes as wide as half the smaller of it and each neighbour. */
function shapedWindow(n: number, [previous = n, next = n]: number[]): Float64Array {
	const window = new Float64Array(n);
	const [left, right] = [Math.min(previous, n) / 2, Math.min(next, n) / 2];
	const [leftStart, rightStart] = [n / 4 - left / 2, (3 * n) / 4 - right / 2];
	for (let i = Math.max(0, leftStart); i < rightStart + right; i++) {
		if (i < leftStart + left) window[i] = slope(i - leftStart, left);
		else if (i < rightStart) window[i] = 1;
		else window[i] = slope(i - rightStart + right, right);
	}
	return window;
}

/** Each channel's floor curve, undefined for a channel silent in the packet. */
function floorCurves(
	reader: LsbReader,
	stream: VorbisStream,
	mapping: VorbisMapping,
	half: number,
) {
	const { setup } = stream;
	return mapping.mux.map((submap) => {
		const floor = setup.floors[mapping.submaps[submap]?.floor ?? 0];
		return floor?.curve(reader, setup.books, half);
	});
}

/** Which channels have no residue: those silent in the packet, unless coupled with one that has sound. */
function silentChannels(curves: (Float64Array | undefined)[], mapping: VorbisMapping): boolean[] {
	const silent = curves.map((curve) => curve === undefined);
	for (const [magnitude, angle] of mapping.couplings) {
		if (!silent[magnitude] || !silent[angle]) [silent[magnitude], silent[angle]] = [false, false];
	}
	return silent;
}

/** What decoding a packet's residues takes besides the reader. */
interface ResidueContext {
	stream: VorbisStream;
	mapping: VorbisMapping;
	silent: boolean[];
	half: number;
}

/** Each channel's residue vector of `half` values, each submap's residue added to its own channels. */
function residueVectors(reader: LsbReader, { stream, mapping, silent, half }: ResidueContext) {
	const vectors = silent.map(() => new Float64Array(half));
	mapping.submaps.forEach((submap, index) => {
		const channels = mapping.mux.flatMap((s, channel) => (s === index ? [channel] : []));
		const picked = channels.map((channel) => vectors[channel] as Float64Array);
		const quiet = channels.map((channel) => silent[channel] ?? true);
		stream.setup.residues[submap.residue]?.decode(reader, stream.setup.books, picked, quiet);
	});
	return vectors;
}

/** A magnitude and angle as the two channels they stand for. */
function uncoupled(magnitude: number, angle: number): [number, number] {
	if (magnitude > 0)
		return angle > 0 ? [magnitude, magnitude - angle] : [magnitude + angle, magnitude];
	return angle > 0 ? [magnitude, magnitude + angle] : [magnitude - angle, magnitude];
}

/** Undoes the square polar coupling of each channel pair, last pair first. */
function uncouple(vectors: Float64Array[], couplings: [number, number][]): void {
	for (const [m, a] of [...couplings].reverse()) {
		const [magnitudes, angles] = [vectors[m], vectors[a]];
		if (magnitudes === undefined || angles === undefined) continue;
		for (let i = 0; i < magnitudes.length; i++) {
			[magnitudes[i], angles[i]] = uncoupled(magnitudes[i] ?? 0, angles[i] ?? 0);
		}
	}
}

/** The windowed samples of a channel: its residue times its floor curve, inverse transformed; silence for a silent channel. */
function channelSamples(
	vector: Float64Array,
	curve: Float64Array | undefined,
	window: Float64Array,
) {
	if (curve === undefined) return new Float64Array(window.length);
	const spectrum = new Float64Array(curve.length);
	for (let i = 0; i < curve.length; i++) spectrum[i] = (curve[i] ?? 0) * (vector[i] ?? 0);
	const samples = inverseMdct(spectrum);
	for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] ?? 0) * (window[i] ?? 0);
	return samples;
}

/** Decodes an audio packet into each channel's windowed block; undefined for a packet that is not one. */
function decodePacket(packet: Uint8Array, stream: VorbisStream): Block | undefined {
	const reader = lsbReader(packet);
	const { setup, blocksizes } = stream;
	if (reader.bit() !== 0) return undefined;
	const mode = setup.modes[reader.bits(ilog(setup.modes.length - 1))];
	const mapping = setup.mappings[mode?.mapping ?? 0];
	if (mode === undefined || mapping === undefined) return undefined;
	const size = blocksizes[mode.long ? 1 : 0];
	const neighbours = mode.long
		? [reader.bit(), reader.bit()].map((flag) => blocksizes[flag] ?? size)
		: [];
	const curves = floorCurves(reader, stream, mapping, size / 2);
	const silent = silentChannels(curves, mapping);
	const vectors = residueVectors(reader, { stream, mapping, silent, half: size / 2 });
	uncouple(vectors, mapping.couplings);
	const window = blockWindow(size, neighbours);
	return {
		size,
		samples: vectors.map((vector, channel) => channelSamples(vector, curves[channel], window)),
	};
}

/** The samples from the middle of the previous block to the middle of this one, the overlapping halves added. */
function overlapped(previous: Block, current: Block, channel: number): Float32Array {
	const [p, n] = [previous.size, current.size];
	const start = (3 * p) / 4 - n / 4;
	const out = new Float32Array(p / 4 + n / 4);
	const [before, now] = [previous.samples[channel], current.samples[channel]];
	for (let j = 0; j < out.length; j++) {
		const t = p / 2 + j;
		out[j] = (t < p ? (before?.[t] ?? 0) : 0) + (t >= start ? (now?.[t - start] ?? 0) : 0);
	}
	return out;
}

/** Joins the parts of a channel, keeping `total` samples after dropping `skip` from the start. */
function joined(parts: Float32Array[], skip: number, total: number): Float32Array {
	return joinSamples(parts).slice(skip, skip + total);
}

/** The audio packets decoded and overlapped, with each packet's output count and the granule position its page ends on; yields the share of the packets decoded. */
function* decodeAll(packets: OggPacket[], stream: VorbisStream) {
	const parts: Float32Array[][] = Array.from({ length: stream.channels }, () => []);
	const ends: { decoded: number; granule: number }[] = [];
	let previous: Block | undefined;
	let decoded = 0;
	const audio = packets.slice(3);
	for (const [index, packet] of audio.entries()) {
		yield index / audio.length;
		const block = decodePacket(packet.data, stream);
		if (block === undefined) continue;
		if (previous !== undefined) {
			const [before, now] = [previous, block];
			parts.forEach((list, channel) => {
				list.push(overlapped(before, now, channel));
			});
			decoded += previous.size / 4 + block.size / 4;
		}
		previous = block;
		if (packet.granule >= 0) ends.push({ decoded, granule: packet.granule });
	}
	return { parts, ends, decoded };
}

/**
 * The audio of an Ogg Vorbis file: each audio packet's floors, residues and coupling undone, its
 * blocks transformed, windowed and overlapped. A first page ending before the samples decoded by
 * then drops the extra ones from the start; the last page's granule position cuts the end. Yields
 * the share of the packets decoded.
 */
export function* decodeVorbis(
	bytes: Uint8Array,
): Generator<number, { sampleRate: number; channels: Float32Array[] }, void> {
	const packets = oggPackets(bytes);
	const stream = readStream(packets);
	const { parts, ends, decoded } = yield* decodeAll(packets, stream);
	const [first, last] = [ends[0], ends.at(-1)];
	const skip =
		first !== undefined && first !== last ? Math.max(0, first.decoded - first.granule) : 0;
	const total = last === undefined ? decoded - skip : Math.min(decoded - skip, last.granule);
	return {
		sampleRate: stream.sampleRate,
		channels: parts.map((list) => joined(list, skip, total)),
	};
}
