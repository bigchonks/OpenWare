import { joinBytes } from "../../../shared/join-bytes.ts";

/** An encoder of wasm-media-encoders: it takes samples a chunk at a time, then finishes the file. */
interface ChunkEncoder {
	encode(samples: readonly Float32Array[]): Uint8Array;
	finalize(): Uint8Array;
}

/** The samples handed to the encoder at a time. */
const CHUNK = 65536;

/** The whole file `encoder` makes of the channels, fed a chunk at a time; each output is copied before the next call reuses its memory. */
export function runEncoder(encoder: ChunkEncoder, channels: readonly Float32Array[]): Uint8Array {
	const length = channels[0]?.length ?? 0;
	const parts: Uint8Array[] = [];
	for (let start = 0; start < length; start += CHUNK) {
		const chunk = channels.map((samples) => samples.subarray(start, start + CHUNK));
		parts.push(encoder.encode(chunk).slice());
	}
	parts.push(encoder.finalize().slice());
	return joinBytes(parts);
}
