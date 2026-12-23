/** `selected` with each of `names` added, or removed where it was there, as Ctrl and a click do. */
export function toggleNames(selected: Iterable<string>, names: readonly string[]): Set<string> {
	const toggled = new Set(selected);
	for (const name of names) {
		if (!toggled.delete(name)) toggled.add(name);
	}
	return toggled;
}
