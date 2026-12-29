import type { StyleEntry } from "./styles.ts";

/** The ids of a style and of those that it is based on in turn, each once. */
export function basesOf(
	entries: readonly Pick<StyleEntry, "id" | "basedOn">[],
	id: string | undefined,
): ReadonlySet<string> {
	const bases = new Map(entries.map((entry) => [entry.id, entry.basedOn]));
	const found = new Set<string>();
	let next = id;
	while (next !== undefined && bases.has(next) && !found.has(next)) {
		found.add(next);
		next = bases.get(next);
	}
	return found;
}
