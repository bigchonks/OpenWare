/** How a subframe's residuals are Rice coded: the partition order and each partition's parameter. */
export interface RicePlan {
	order: number;
	parameters: number[];
	/** The estimated size of the coded residuals, in bits. */
	bits: number;
}

/** The highest Rice parameter the 5-bit parameter field holds below its escape code. */
const MAX_PARAMETER = 30;

/** A residual as the unsigned number Rice coding writes: 0, -1, 1, -2, 2, … become 0, 1, 2, 3, 4, …. */
const folded = (residual: number) => (residual >= 0 ? 2 * residual : -2 * residual - 1);

/** The best parameter for `count` values that sum to `sum` once folded, and its estimated bits. */
function bestParameter(sum: number, count: number): [number, number] {
	let best: [number, number] = [0, Number.POSITIVE_INFINITY];
	for (let parameter = 0; parameter <= MAX_PARAMETER; parameter++) {
		const bits = count * (parameter + 1) + Math.floor(sum / 2 ** parameter);
		if (bits < best[1]) best = [parameter, bits];
	}
	return best;
}

/** The sums of the folded residuals in each of the 2^`order` partitions; the first holds `warmUp` fewer. */
function partitionSums(residuals: Int32Array, order: number, warmUp: number): number[] {
	const parts = 2 ** order;
	const size = (residuals.length + warmUp) / parts;
	const sums = new Array<number>(parts).fill(0);
	residuals.forEach((residual, i) => {
		const part = Math.floor((i + warmUp) / size);
		sums[part] = (sums[part] ?? 0) + folded(residual);
	});
	return sums;
}

/** The sums of each pair of neighbouring partitions: the sums of the next lower order. */
const merged = (sums: number[]) =>
	Array.from({ length: sums.length / 2 }, (_, i) => (sums[2 * i] ?? 0) + (sums[2 * i + 1] ?? 0));

/** The partition orders the block allows: each partition holds a whole number of samples, the first more than `warmUp`. */
function highestOrder(blockSize: number, warmUp: number, limit: number): number {
	let order = 0;
	while (
		order < limit &&
		blockSize % 2 ** (order + 1) === 0 &&
		blockSize / 2 ** (order + 1) > warmUp
	)
		order++;
	return order;
}

/** The plan of one partition order from its partition sums. */
function planOf(sums: number[], order: number, counts: (part: number) => number): RicePlan {
	const chosen = sums.map((sum, part) => bestParameter(sum, counts(part)));
	const bits = chosen.reduce((total, [, partBits]) => total + 5 + partBits, 0);
	return { order, parameters: chosen.map(([parameter]) => parameter), bits };
}

/**
 * The cheapest Rice coding of the residuals of a block of `residuals.length + warmUp` samples,
 * trying every partition order up to `maxOrder` that the block allows.
 */
export function ricePlan(residuals: Int32Array, warmUp: number, maxOrder: number): RicePlan {
	const blockSize = residuals.length + warmUp;
	const top = highestOrder(blockSize, warmUp, maxOrder);
	let sums = partitionSums(residuals, top, warmUp);
	let best: RicePlan | undefined;
	for (let order = top; order >= 0; order--) {
		const size = blockSize / 2 ** order;
		const plan = planOf(sums, order, (part) => (part === 0 ? size - warmUp : size));
		if (best === undefined || plan.bits < best.bits) best = plan;
		sums = merged(sums);
	}
	return best ?? { order: 0, parameters: [0], bits: 0 };
}
