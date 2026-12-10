/** The table of a most-significant-bit-first CRC with generator `poly`, `bits` wide. */
function table(poly: number, bits: number): Uint16Array {
	const top = 1 << (bits - 1);
	const mask = (1 << bits) - 1;
	return Uint16Array.from({ length: 256 }, (_, byte) => {
		let crc = byte << (bits - 8);
		for (let bit = 0; bit < 8; bit++) crc = (crc & top ? (crc << 1) ^ poly : crc << 1) & mask;
		return crc;
	});
}

const TABLES = { 8: table(0x07, 8), 16: table(0x8005, 16) };

/** FLAC's CRC-8 of a frame header, or CRC-16 of a whole frame, both starting from zero. */
export function flacChecksum(bytes: Uint8Array, bits: 8 | 16): number {
	const crcs = TABLES[bits];
	const mask = (1 << bits) - 1;
	let crc = 0;
	for (const byte of bytes) crc = ((crc << 8) ^ (crcs[(crc >> (bits - 8)) ^ byte] ?? 0)) & mask;
	return crc;
}
