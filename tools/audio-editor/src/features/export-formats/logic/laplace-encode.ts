import type { RangeEncoder } from "./range-encoder.ts";

/** The total frequency of the Laplace model, 2^15. */
const TOTAL = 32768;
/** The least frequency every value keeps, so that each stays codable. */
const MIN_PROBABILITY = 1;
/** The frequencies the minimum leaves for the values beyond 0. */
const SPREAD = TOTAL - 32 * MIN_PROBABILITY;

interface Interval {
	low: number;
	size: number;
	/** The value the interval codes, which may be nearer zero than the one asked for. */
	value: number;
}

/** The interval of the tail where frequencies have decayed to the minimum: values beyond that are spaced evenly. */
function flatTail(magnitude: number, reached: { index: number; low: number }, sign: number) {
	const room = (TOTAL - reached.low + MIN_PROBABILITY - 1 - sign) >> 1;
	const step = Math.min(magnitude - reached.index, room - 1);
	const low = reached.low + 2 * step * MIN_PROBABILITY + MIN_PROBABILITY + sign;
	return {
		low,
		size: Math.min(MIN_PROBABILITY, TOTAL - low),
		value: (reached.index + step + sign) ^ sign,
	};
}

/** The interval of `value` in a Laplace model whose frequency at 0 is `zero` and falls by `decay`/2^14 per step. */
function interval(value: number, zero: number, decay: number): Interval {
	if (value === 0) return { low: 0, size: zero, value };
	const sign = value < 0 ? -1 : 0;
	const magnitude = (value + sign) ^ sign;
	let low = zero;
	let size = ((SPREAD - zero) * (16384 - decay)) >> 15;
	let index = 1;
	for (; size > 0 && index < magnitude; index++) {
		size *= 2;
		low += size + 2 * MIN_PROBABILITY;
		size = (size * decay) >> 15;
	}
	if (size === 0) return flatTail(magnitude, { index, low }, sign);
	size += MIN_PROBABILITY;
	return { low: low + (size & ~sign), size, value };
}

/** Encodes `value` with the Laplace model of CELT's coarse energy; returns the value coded, which a far tail may clamp. */
export function laplaceEncode(
	encoder: RangeEncoder,
	value: number,
	model: { zero: number; decay: number },
): number {
	const coded = interval(value, model.zero, model.decay);
	encoder.encodeBin(coded.low, coded.low + coded.size, 15);
	return coded.value;
}
