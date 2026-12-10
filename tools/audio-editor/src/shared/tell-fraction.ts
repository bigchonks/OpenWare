/** The thresholds the top bits of the range are compared with, for each eighth of a bit. */
const FRACTION_STEPS = [35733, 38967, 42495, 46340, 50535, 55109, 60097, 65535];

/** The number of bits `value` needs, 0 for 0. */
const bitLength = (value: number) => (value === 0 ? 0 : 32 - Math.clz32(value));

/**
 * The bits an Opus range coder has used, in eighths of a bit, as libopus's ec_tell_frac works
 * them out from the bits it has counted and the size of its range.
 */
export function tellFraction(totalBits: number, range: number): number {
	const rangeBits = bitLength(range);
	const top = Math.floor(range / 2 ** (rangeBits - 16));
	let step = (top >>> 12) - 8;
	if (top > (FRACTION_STEPS[step] ?? 0)) step++;
	return totalBits * 8 - (rangeBits * 8 + step);
}
