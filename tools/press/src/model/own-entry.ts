/** What a record holds under a name of its own, or undefined where it has none. */
export function ownEntry<Entry>(
	record: Readonly<Record<string, Entry>>,
	name: string,
): Entry | undefined {
	return Object.hasOwn(record, name) ? record[name] : undefined;
}
