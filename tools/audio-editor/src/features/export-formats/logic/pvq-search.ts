/** Puts about `pulses` pulses along `x` (all values at least 0) at once, as a start when there are many. */
function project(x: Float64Array, pulses: number, found: Int32Array): number {
	let sum = x.reduce((total, value) => total + value, 0);
	if (!(sum > 1e-15 && sum < 64)) {
		x.fill(0);
		x[0] = 1;
		sum = 1;
	}
	const scale = (pulses + 0.8) / sum;
	let placed = 0;
	x.forEach((value, j) => {
		found[j] = Math.floor(scale * value);
		placed += found[j] ?? 0;
	});
	return placed;
}

/** The sums the search scores against: x·y, and y·y with the 1 every new pulse adds. */
interface Sums {
	xy: number;
	yy: number;
}

/** The position whose next pulse best raises the correlation (x·y)²/(y·y). */
function bestPosition(x: Float64Array, found: Int32Array, sums: Sums): number {
	let best = 0;
	let bestNumerator = (sums.xy + (x[0] ?? 0)) ** 2;
	let bestDenominator = sums.yy + 2 * (found[0] ?? 0);
	for (let j = 1; j < x.length; j++) {
		const numerator = (sums.xy + (x[j] ?? 0)) ** 2;
		const denominator = sums.yy + 2 * (found[j] ?? 0);
		if (bestDenominator * numerator > denominator * bestNumerator) {
			[best, bestNumerator, bestDenominator] = [j, numerator, denominator];
		}
	}
	return best;
}

/** The sums of the pulses placed so far. */
function sumsOf(x: Float64Array, found: Int32Array): Sums {
	const sums = { xy: 0, yy: 0 };
	found.forEach((count, j) => {
		sums.xy += (x[j] ?? 0) * count;
		sums.yy += count * count;
	});
	return sums;
}

/** Puts all `left` pulses on the first position at once, as libopus does when far too many are left. */
function pileOnFirst(found: Int32Array, sums: Sums, left: number): void {
	const first = found[0] ?? 0;
	sums.yy += left * left + 2 * left * first;
	found[0] = first + left;
}

/** Places `left` pulses one at a time, each where it raises the correlation most. */
function placeOneByOne(x: Float64Array, found: Int32Array, sums: Sums, left: number): void {
	for (let placed = 0; placed < left; placed++) {
		sums.yy += 1;
		const j = bestPosition(x, found, sums);
		const count = found[j] ?? 0;
		sums.xy += x[j] ?? 0;
		sums.yy += 2 * count;
		found[j] = count + 1;
	}
}

/**
 * The vector of `pulses` integer pulses that points closest to `shape`, as libopus's
 * op_pvq_search does: a projection when there are many pulses, then one pulse at a time where it
 * raises the correlation most.
 */
export function pvqSearch(shape: Float64Array, pulses: number): Int32Array {
	const x = shape.map(Math.abs);
	const found = new Int32Array(x.length);
	const left = pulses > x.length >> 1 ? pulses - project(x, pulses, found) : pulses;
	const sums = sumsOf(x, found);
	if (left > x.length + 3) pileOnFirst(found, sums, left);
	else placeOneByOne(x, found, sums, left);
	return found.map((count, j) => ((shape[j] ?? 0) < 0 ? -count : count));
}
