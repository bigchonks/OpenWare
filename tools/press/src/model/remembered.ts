/** A function that reads something of an object that never changes, and so reads each one once. */
export function remembered<Source extends object, Read>(
	read: (source: Source) => Read,
): (source: Source) => Read {
	const known = new WeakMap<Source, { readonly value: Read }>();
	return (source) => {
		const found = known.get(source) ?? { value: read(source) };
		known.set(source, found);
		return found.value;
	};
}
