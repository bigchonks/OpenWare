/** The one of `all` with a name, or else the one whose name differs only in its capitals, as in Word. */
export function findNamed<Named extends { readonly name: string }>(
	all: readonly Named[],
	name: string,
): Named | undefined {
	const lower = name.toLowerCase();
	return (
		all.find((each) => each.name === name) ?? all.find((each) => each.name.toLowerCase() === lower)
	);
}
