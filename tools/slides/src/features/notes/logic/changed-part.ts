/** What turns one text into another: the characters from start to end of the first, and what is typed over them. */
interface ChangedPart {
	readonly start: number;
	readonly end: number;
	readonly typed: string;
}

/** Whether the UTF-16 unit at `index` is the second half of a character. */
function splitsCharacter(text: string, index: number): boolean {
	const unit = text.charCodeAt(index);
	return unit >= 0xdc00 && unit <= 0xdfff;
}

/** How many characters two texts start with alike, no more than `most`, and without half of one. */
function sameStart(before: string, after: string, most: number): number {
	const longest = Math.min(before.length, after.length, most);
	let count = 0;
	while (count < longest && before[count] === after[count]) count += 1;
	const isSplit = splitsCharacter(before, count) || splitsCharacter(after, count);
	return isSplit && count > 0 ? count - 1 : count;
}

/** How many characters two texts end with alike, no more than `most`, and without half of one. */
function sameEnd(before: string, after: string, most: number): number {
	let count = 0;
	while (count < most && before.at(-1 - count) === after.at(-1 - count)) count += 1;
	return count > 0 && splitsCharacter(before, before.length - count) ? count - 1 : count;
}

/**
 * The part of `before` that differs from `after`, so that the rest keeps its formatting. `cursor` is
 * where the person types, if anywhere, which tells which of several like characters is the new one.
 */
export function changedPart(
	before: string,
	after: string,
	cursor = Number.POSITIVE_INFINITY,
): ChangedPart {
	const start = sameStart(before, after, cursor);
	const end = sameEnd(before, after, Math.min(before.length, after.length) - start);
	return {
		start,
		end: before.length - end,
		typed: after.slice(start, after.length - end),
	};
}
