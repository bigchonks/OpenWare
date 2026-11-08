import { createSignal } from "solid-js";

const [selected, setSelected] = createSignal<ReadonlySet<string>>(new Set());
let anchor: string | undefined;

/** The keys of the selected pages. */
export { selected };

export function isSelected(key: string): boolean {
	return selected().has(key);
}

export function selectOnly(key: string): void {
	setSelected(new Set([key]));
	anchor = key;
}

/** Adds the page to the selection, or takes it out. */
export function toggleSelected(key: string): void {
	const next = new Set(selected());
	if (next.has(key)) next.delete(key);
	else next.add(key);
	setSelected(next);
	anchor = key;
}

/** Selects every page from the last clicked one to `key`, in the order of `keys`. */
export function selectRange(keys: readonly string[], key: string): void {
	const from = anchor === undefined ? -1 : keys.indexOf(anchor);
	const to = keys.indexOf(key);
	if (from === -1 || to === -1) {
		selectOnly(key);
		return;
	}
	setSelected(new Set(keys.slice(Math.min(from, to), Math.max(from, to) + 1)));
}

export function selectAll(keys: readonly string[]): void {
	setSelected(new Set(keys));
}

export function clearSelection(): void {
	setSelected(new Set<string>());
	anchor = undefined;
}
