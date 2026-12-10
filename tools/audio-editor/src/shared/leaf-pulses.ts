import { pulseCache } from "./pulse-cache.ts";

/** The lowest pseudo-pulse count whose cost in the cache row reaches `wanted`, found by bisection. */
function lowestReaching(row: readonly number[], wanted: number): number {
	let low = 0;
	let high = row[0] ?? 0;
	for (let step = 0; step < 6; step++) {
		const middle = (low + high + 1) >> 1;
		if ((row[middle] ?? 0) >= wanted) high = middle;
		else low = middle;
	}
	return high;
}

/** The pseudo-pulse count whose cost in the cache row is nearest `bits`. */
function bitsToPulses(row: readonly number[], bits: number): number {
	const wanted = bits - 1;
	const high = lowestReaching(row, wanted);
	const low = Math.max(0, high - 1);
	const lowCost = low === 0 ? -1 : (row[low] ?? 0);
	return wanted - lowCost <= (row[high] ?? 0) - wanted ? low : high;
}

const pulsesToBits = (row: readonly number[], count: number) =>
	count === 0 ? 0 : (row[count] ?? 0) + 1;

/** The pulses a pseudo-pulse count stands for: exact up to 8, then on a rough log scale. */
const pulsesOf = (count: number) => (count < 8 ? count : (8 + (count & 7)) << ((count >> 3) - 1));

/**
 * The pulses a part of band `band`, split down to `lm`, codes with `bits` eighth bits, as
 * libopus's quant_partition finds them: as many as the bits buy, fewer while they cost more than
 * the frame's `remaining` eighth bits; and what they cost.
 */
export function leafPulses(band: number, lm: number, bits: number, remaining: number) {
	const row = pulseCache(band, lm);
	let count = bitsToPulses(row, bits);
	let cost = pulsesToBits(row, count);
	while (remaining - cost < 0 && count > 0) {
		count--;
		cost = pulsesToBits(row, count);
	}
	return { pulses: pulsesOf(count), cost };
}
