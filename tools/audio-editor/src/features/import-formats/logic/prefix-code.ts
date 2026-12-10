/** A prefix code: reads bits, the first bit of the code first, and gives the value they code. */
export interface PrefixCode {
	/** The value of the code `bit` reads, or undefined when no value has the code read. */
	decode(bit: () => number): number | undefined;
}

/** The longest code a tree may hold. */
const MAX_DEPTH = 32;

/** The tree's node `node` child for `bit`, made when it has none yet; `next` gives the new node's index. */
function child(tree: Int32Array, branch: number, next: () => number): number {
	if (tree[branch] === 0) tree[branch] = next();
	return tree[branch] ?? 0;
}

/** Walks the tree from the root, a bit at a time, to a leaf's value; undefined at a missing branch. */
function walk(tree: Int32Array, bit: () => number): number | undefined {
	let node = 0;
	for (let depth = 0; depth <= MAX_DEPTH; depth++) {
		const next = tree[2 * node + bit()] ?? 0;
		if (next < 0) return -next - 1;
		if (next === 0) return undefined;
		node = next;
	}
	return undefined;
}

/**
 * The code of values 0, 1, … with the given code `lengths` and `codes`, as a binary tree: entries
 * 2n and 2n + 1 are node n's children for a 0 and a 1 bit, each the index of another node, or for
 * a leaf the value plus one negated. A value of length 0 has no code.
 */
export function prefixCode(lengths: readonly number[], codes: readonly number[]): PrefixCode {
	const tree = new Int32Array(Math.max(2, lengths.length * 4));
	let nodes = 1;
	const next = () => nodes++;
	lengths.forEach((length, value) => {
		if (length === 0) return;
		const code = codes[value] ?? 0;
		let node = 0;
		for (let bit = length - 1; bit > 0; bit--)
			node = child(tree, 2 * node + (Math.floor(code / 2 ** bit) & 1), next);
		tree[2 * node + (code & 1)] = -(value + 1);
	});
	return { decode: (bit) => walk(tree, bit) };
}
