// The seed of a validation run. Validation uses the public default, so a miner runs exactly what
// validators run; the winner check runs a winner's newly passing tests again with a seed drawn at
// check time, which a tool that returns prepared results for the default inputs fails.

/** The seed when OPENWARE_SEED is not set: validation's own. */
export const DEFAULT_SEED = "openware";

/** The run's seed: OPENWARE_SEED, or the public default when it is not set. */
export function seed(): string {
	return process.env.OPENWARE_SEED || DEFAULT_SEED;
}

/** FNV-1a: a 32-bit hash of `text`. */
function hash(text: string): number {
	let value = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		value ^= text.charCodeAt(i);
		value = Math.imul(value, 0x01000193);
	}
	return value >>> 0;
}

/** Deterministic values drawn from a seed (Mulberry32). */
export class Random {
	private state: number;

	constructor(label: string, from: string) {
		this.state = hash(`${from}\u0000${label}`);
	}

	/** A number from 0 up to, not including, 1. */
	next(): number {
		this.state = (this.state + 0x6d2b79f5) >>> 0;
		let t = this.state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	}

	/** A whole number from `min` to `max`, both included. */
	int(min: number, max: number): number {
		return min + Math.floor(this.next() * (max - min + 1));
	}

	/** A number from `min` up to `max`. */
	float(min: number, max: number): number {
		return min + this.next() * (max - min);
	}

	/** One of `items`. */
	pick<T>(items: readonly T[]): T {
		if (items.length === 0) throw new Error("There is nothing to pick from");
		return items[this.int(0, items.length - 1)] as T;
	}

	/** `items` in a new order. */
	shuffle<T>(items: readonly T[]): T[] {
		const shuffled = [...items];
		for (let i = shuffled.length - 1; i > 0; i--) {
			const j = this.int(0, i);
			const kept = shuffled[i] as T;
			shuffled[i] = shuffled[j] as T;
			shuffled[j] = kept;
		}
		return shuffled;
	}
}

/**
 * The values of `label`, such as a test's id, for the run's seed or for `from`. Each label has a
 * sequence of its own, so a test's values never depend on another test or on the order tests run.
 */
export function random(label: string, from: string = seed()): Random {
	return new Random(label, from);
}

const CONSONANTS = "bdfgklmnprstvz";
const VOWELS = "aeiou";

/** A made-up word of three syllables, such as Kovami, unlike the words of `taken` in any case. */
export function word(values: Random, taken: readonly string[] = []): string {
	for (;;) {
		let made = "";
		for (let i = 0; i < 3; i++) made += values.pick([...CONSONANTS]) + values.pick([...VOWELS]);
		const found = made.charAt(0).toUpperCase() + made.slice(1);
		if (!taken.some((other) => other.toLowerCase() === found.toLowerCase())) return found;
	}
}
