/** Values with null for each that is not the same everywhere. */
type Shared<Values extends object> = { readonly [Name in keyof Values]: Values[Name] | null };

/** What several objects of the same shape have in common, with null where they differ. Lists and objects in them are the same where they hold the same. */
export function sharedValues<Values extends object>(
	first: Values,
	others: readonly Values[],
): Shared<Values> {
	const names = Object.keys(first) as (keyof Values)[];
	const written = (values: Values, name: keyof Values) => JSON.stringify(values[name]);
	const different = names.filter((name) =>
		others.some((each) => written(each, name) !== written(first, name)),
	);
	return { ...first, ...Object.fromEntries(different.map((name) => [name, null])) };
}
