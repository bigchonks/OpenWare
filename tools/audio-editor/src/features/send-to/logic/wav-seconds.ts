/** The length in seconds of the audio a WAV file holds, from its format and data chunks; 0 for a file that is no WAV. */
export function wavSeconds(bytes: Uint8Array): number {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const tag = (at: number) => new TextDecoder().decode(bytes.subarray(at, at + 4));
	if (bytes.length < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return 0;
	let bytesPerSecond = 0;
	for (let at = 12; at + 8 <= bytes.length; ) {
		const size = view.getUint32(at + 4, true);
		if (tag(at) === "fmt " && at + 20 <= bytes.length)
			bytesPerSecond = view.getUint32(at + 16, true);
		if (tag(at) === "data") {
			const held = Math.min(size, bytes.length - at - 8);
			return bytesPerSecond > 0 ? held / bytesPerSecond : 0;
		}
		at += 8 + size + (size % 2);
	}
	return 0;
}
