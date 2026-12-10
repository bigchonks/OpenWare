import { createEncoder, createOggEncoder } from "wasm-media-encoders";
import { runEncoder } from "./run-encoder.ts";

/** The stream's serial number, the same in every file: "Suit". */
const SERIAL = 0x53756974;

/** The channels, mono or stereo, as an Ogg Vorbis file at `quality` from 0 to 10; the encoder loads from the URL `wasm`, or without one from the copy inlined in its library. */
export async function encodeVorbis(
	channels: readonly Float32Array[],
	rate: number,
	quality: number,
	wasm?: string,
): Promise<Uint8Array> {
	const encoder = await (wasm === undefined
		? createOggEncoder()
		: createEncoder("audio/ogg", wasm));
	encoder.configure({
		sampleRate: rate,
		channels: channels.length === 1 ? 1 : 2,
		vbrQuality: quality,
		oggSerialNo: SERIAL,
	});
	return runEncoder(encoder, channels);
}
