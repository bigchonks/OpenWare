/** The bias μ-law adds to every magnitude before it finds the segment. */
const BIAS = 0x84;

/** A G.711 μ-law byte as the signed 16-bit sample it stands for. */
export function muLawSample(byte: number): number {
	const code = ~byte & 0xff;
	const exponent = (code >> 4) & 0x07;
	const mantissa = code & 0x0f;
	const magnitude = (((mantissa << 3) + BIAS) << exponent) - BIAS;
	return code & 0x80 ? -magnitude : magnitude;
}
