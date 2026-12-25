/** Text cut at some offsets, in any order, of which those outside it cut nothing. */
export function cutText(
	text: string,
	offsets: readonly number[],
): { readonly start: number; readonly text: string }[] {
	const inside = offsets.filter((offset) => offset > 0 && offset < text.length);
	const starts = [...new Set([0, ...inside])].sort((one, other) => one - other);
	return starts.map((start, at) => ({ start, text: text.slice(start, starts[at + 1]) }));
}
