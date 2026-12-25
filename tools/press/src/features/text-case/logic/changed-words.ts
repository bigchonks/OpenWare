/** A stretch of a text. */
interface WordStretch {
	readonly from: number;
	readonly to: number;
}

/** The words that differ between a text and one as long as it, those next to each other as one stretch. */
export function changedWords(before: string, after: string): WordStretch[] {
	const stretches: WordStretch[] = [];
	/** Where the stretch starts that the word before is in, or undefined where that has not changed. */
	let start: number | undefined;
	for (const { 0: word, index } of before.matchAll(/\S+/g)) {
		const to = index + word.length;
		if (after.slice(index, to) === word) {
			start = undefined;
			continue;
		}
		if (start !== undefined) stretches.pop();
		start ??= index;
		stretches.push({ from: start, to });
	}
	return stretches;
}
