import type { RangeDecoder } from "./range-decoder.ts";

/** The total frequency of the Laplace distribution, and the least frequency any value has. */
const TOTAL = 32768;
const MIN_PROBABILITY = 1;
/** The values on each side whose frequency is above the minimum, at most. */
const SPREAD = TOTAL - 32 * MIN_PROBABILITY;

/** The frequency of ±1, from the frequency of 0 and the decay, in 1/16384. */
const firstFrequency = (zero: number, decay: number) => ((SPREAD - zero) * (16384 - decay)) >> 15;

/** A value's magnitude, the start of its frequency span and its size. */
interface Symbol {
	value: number;
	low: number;
	size: number;
}

/** Walks the decaying frequencies of the values beyond 0 to the one `target` falls in, then the sign. */
function beyondZero(target: number, zero: number, decay: number): Symbol {
	const symbol = { value: 1, low: zero, size: firstFrequency(zero, decay) + MIN_PROBABILITY };
	while (symbol.size > MIN_PROBABILITY && target >= symbol.low + 2 * symbol.size) {
		symbol.size *= 2;
		symbol.low += symbol.size;
		symbol.size = (((symbol.size - 2 * MIN_PROBABILITY) * decay) >> 15) + MIN_PROBABILITY;
		symbol.value++;
	}
	if (symbol.size <= MIN_PROBABILITY) {
		const steps = (target - symbol.low) >> 1;
		symbol.value += steps;
		symbol.low += 2 * steps * MIN_PROBABILITY;
	}
	return withSign(symbol, target);
}

/** The value negative when `target` falls in the lower of the two spans of its magnitude. */
function withSign(symbol: Symbol, target: number): Symbol {
	if (target < symbol.low + symbol.size) return { ...symbol, value: -symbol.value };
	return { ...symbol, low: symbol.low + symbol.size };
}

/**
 * A value coded with libopus's Laplace distribution of frequency `zero` at 0, in 1/32768, each
 * further value's frequency `decay`/16384 of the last, as ec_laplace_decode reads it.
 */
export function laplaceDecode(decoder: RangeDecoder, zero: number, decay: number): number {
	const target = decoder.decodeBin(15);
	const symbol =
		target >= zero ? beyondZero(target, zero, decay) : { value: 0, low: 0, size: zero };
	decoder.update(symbol.low, Math.min(symbol.low + symbol.size, TOTAL), TOTAL);
	return symbol.value;
}
