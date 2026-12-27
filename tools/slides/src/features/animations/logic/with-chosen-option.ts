/** The options of an effect with one of them chosen, in place of the one chosen before of the same list. `usual` are those of the lists of which none was. */
export function withChosenOption(
	lists: readonly (readonly string[])[],
	{ chosen, usual }: { chosen: readonly string[]; usual: readonly string[] },
	option: string,
): string[] {
	return lists.flatMap((list) => {
		const before = list.find((each) => chosen.includes(each));
		const first = list.find((each) => usual.includes(each));
		const picked = list.includes(option) ? option : (before ?? first);
		return picked === undefined ? [] : [picked];
	});
}
