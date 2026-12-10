const BIAS = 0x84;
const CLIP = 32635;

/** A signed 16-bit sample as a G.711 μ-law byte. */
export function muLaw(sample: number): number {
	const sign = sample < 0 ? 0x80 : 0;
	const magnitude = Math.min(Math.abs(sample), CLIP) + BIAS;
	const exponent = Math.max(0, Math.floor(Math.log2(magnitude)) - 7);
	const mantissa = (magnitude >> (exponent + 3)) & 0x0f;
	return ~(sign | (exponent << 4) | mantissa) & 0xff;
}
