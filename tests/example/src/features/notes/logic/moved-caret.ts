/** Where a caret at `caret` in `before` is in `after`, so that it stays by the same words. */
export function movedCaret(before: string, after: string, caret: number): number {
	let start = 0;
	while (start < caret && before[start] === after[start]) start += 1;
	if (start === caret) return caret;
	let end = 0;
	const rest = Math.min(before.length, after.length) - start;
	while (end < rest && before.at(-1 - end) === after.at(-1 - end)) end += 1;
	const fromEnd = before.length - caret;
	return fromEnd <= end ? after.length - fromEnd : Math.min(caret, after.length);
}
