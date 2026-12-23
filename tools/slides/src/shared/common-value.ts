/** The one value that all of `values` are, or undefined where they differ or there are none. */
export function commonValue<Value>(values: readonly Value[]): Value | undefined {
	const [first, ...others] = new Set(values);
	return others.length === 0 ? first : undefined;
}
