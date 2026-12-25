/** `sections` without the one at `index`, counting from 0, whose slides join the one before it, or the next one when it is the first. */
export function withoutSection<Section extends { readonly slides: readonly number[] }>(
	sections: readonly Section[],
	index: number,
): Section[] {
	const taker = index === 0 ? 1 : index - 1;
	const taken = sections[index]?.slides ?? [];
	const joined = sections.map((section, place) => {
		if (place !== taker) return section;
		const slides = [...section.slides, ...taken].sort((one, other) => one - other);
		return { ...section, slides };
	});
	return joined.toSpliced(index, 1);
}
