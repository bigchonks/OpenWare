/** The length of what a WAV file has before its samples when it holds nothing else. */
const HEADER_LENGTH = 44;

/** Where the first chunk of a WAV file starts, and how long the name and size before each are. */
const FIRST_CHUNK = 12;
const CHUNK_HEADER = 8;

/** The least that the chunk telling the format of the samples holds. */
const FORMAT_LENGTH = 16;

/** The loudest sample of 16 bits. */
const LOUDEST = 32_767;

function writeText(file: Uint8Array, at: number, text: string): void {
	file.set(new TextEncoder().encode(text), at);
}

/** A WAV file with one channel of 16-bit samples, given from -1 to 1, of which `rate` make a second. */
export function waveFile(samples: Float32Array, rate: number): Uint8Array {
	const length = samples.length * 2;
	const file = new Uint8Array(HEADER_LENGTH + length);
	const view = new DataView(file.buffer);
	writeText(file, 0, "RIFF");
	view.setUint32(4, file.length - CHUNK_HEADER, true);
	writeText(file, 8, "WAVEfmt ");
	view.setUint32(16, FORMAT_LENGTH, true);
	// Plain samples, in one channel.
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, rate, true);
	// The bytes of a second, those of a sample, and its bits.
	view.setUint32(28, rate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	writeText(file, 36, "data");
	view.setUint32(40, length, true);
	samples.forEach((sample, index) => {
		view.setInt16(HEADER_LENGTH + index * 2, Math.round(sample * LOUDEST), true);
	});
	return file;
}

function textAt(bytes: Uint8Array, at: number): string {
	return new TextDecoder("latin1").decode(bytes.subarray(at, at + 4));
}

/** Whether bytes are a WAV file that tells its format and holds samples. */
export function isWaveFile(bytes: Uint8Array): boolean {
	if (textAt(bytes, 0) !== "RIFF" || textAt(bytes, 8) !== "WAVE") return false;
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let hasFormat = false;
	let at = FIRST_CHUNK;
	// A chunk without content after its header, as at the end of a file cut short, holds nothing.
	while (at + CHUNK_HEADER < bytes.length) {
		const name = textAt(bytes, at);
		const size = view.getUint32(at + 4, true);
		if (name === "data") return hasFormat && size > 0;
		if (name === "fmt ") hasFormat = size >= FORMAT_LENGTH;
		// Chunks start at even places.
		at += CHUNK_HEADER + size + (size % 2);
	}
	return false;
}
