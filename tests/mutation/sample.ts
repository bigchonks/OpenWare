import { Random } from "../harness/seed.ts";

/**
 * `items` in an order whose every beginning is spread evenly over the parts `partOf` gives: each
 * round takes one item of each part that has any left. The same seed gives the same order, so a
 * larger sample holds the smaller one.
 */
export function spread<T>(items: readonly T[], partOf: (item: T) => string, seed: string): T[] {
	const parts = [...Map.groupBy(items, partOf)].sort(([a], [b]) => (a < b ? -1 : 1));
	const order = new Random("parts", seed).shuffle(parts);
	const queues = order.map(([part, own]) => new Random(part, seed).shuffle(own));
	const rounds = Math.max(0, ...queues.map((queue) => queue.length));
	return Array.from({ length: rounds }, (_, round) =>
		queues.flatMap((queue) => queue.slice(round, round + 1)),
	).flat();
}

/** The part of `items` that shard `index` of `count` takes, counting from 1. */
export function shardOf<T>(items: readonly T[], index: number, count: number): T[] {
	return items.filter((_, position) => position % count === index - 1);
}
