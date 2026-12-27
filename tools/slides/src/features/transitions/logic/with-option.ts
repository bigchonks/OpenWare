/** A transition with an option chosen in each of its groups. */
interface Choice<Name, Option> {
	readonly name: Name;
	readonly options: readonly Option[];
}

/** A choice with `option` in place of the one of the same group, or undefined when none of `groups` has it. */
export function withOption<Name, Option>(
	choice: Choice<Name, Option>,
	groups: readonly (readonly Option[])[],
	option: Option,
): Choice<Name, Option> | undefined {
	if (!groups.some((group) => group.includes(option))) return undefined;
	const options = groups.map((group, index) =>
		group.includes(option) ? option : choice.options[index],
	);
	return { ...choice, options: options.filter((each) => each !== undefined) };
}
