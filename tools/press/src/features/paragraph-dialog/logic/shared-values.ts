/** Values with null for each that is not the same everywhere. */
type Shared<Values extends object> = { readonly [Name in keyof Values]: Values[Name] | null };

/** What several objects of the same shape have in common, with null where they differ. */
export function sharedValues<Values extends object>(
	first: Values,
	others: readonly Values[],
): Shared<Values> {
	const names = Object.keys(first) as (keyof Values)[];
	const different = names.filter((name) => others.some((each) => each[name] !== first[name]));
	return { ...first, ...Object.fromEntries(different.map((name) => [name, null])) };
}
