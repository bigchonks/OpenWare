/** The order of the blocks of each count from 2 to 16 after a Hadamard transform, as libopus's ordery_table has it. */
const HADAMARD_ORDER: Record<number, number[]> = {
	2: [1, 0],
	4: [3, 0, 2, 1],
	8: [7, 0, 4, 3, 6, 1, 5, 2],
	16: [15, 0, 8, 7, 12, 3, 11, 4, 14, 1, 9, 6, 13, 2, 10, 5],
};

/** How a band's `blocks` interleaved blocks of `size` values are reordered, and whether in Hadamard order. */
export interface BlockOrder {
	size: number;
	blocks: number;
	hadamard: boolean;
	/** True to gather each block's values together, false to interleave them again. */
	toBlocks: boolean;
}

/** Where each interleaved block goes among the blocks one after another: in Hadamard order, or as it is. */
function placesOf(order: BlockOrder): number[] {
	const hadamard = order.hadamard ? HADAMARD_ORDER[order.blocks] : undefined;
	return hadamard ?? Array.from({ length: order.blocks }, (_, i) => i);
}

/**
 * Reorders a band's values between interleaved blocks and one block after another, as libopus's
 * deinterleave_hadamard and interleave_hadamard do; Hadamard order puts the blocks of a long
 * block's split in the order its transform leaves them.
 */
export function reorderBlocks(x: Float64Array, order: BlockOrder): void {
	const { size, blocks } = order;
	const out = new Float64Array(size * blocks);
	placesOf(order).forEach((block, i) => {
		for (let j = 0; j < size; j++) {
			const [interleaved, gathered] = [j * blocks + i, block * size + j];
			const [to, from] = order.toBlocks ? [gathered, interleaved] : [interleaved, gathered];
			out[to] = x[from] ?? 0;
		}
	});
	x.set(out);
}
