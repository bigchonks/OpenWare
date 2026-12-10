import { joinBytes } from "../../../shared/join-bytes.ts";

/** The parts of a channel one after another in one array. */
export function joinSamples(parts: readonly Float32Array[]): Float32Array {
	const bytes = parts.map((part) => new Uint8Array(part.buffer, part.byteOffset, part.byteLength));
	return new Float32Array(joinBytes(bytes).buffer);
}
