/** The choices of a list with the names they show, which `nameOf` gives. */
export function namedChoices<Choice extends string>(
	choices: readonly Choice[],
	nameOf: (choice: Choice) => string,
): { readonly value: Choice; readonly label: string }[] {
	return choices.map((value) => ({ value, label: nameOf(value) }));
}
