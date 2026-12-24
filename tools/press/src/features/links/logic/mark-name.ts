/** The most characters that Word lets a bookmark's name have. */
const LONGEST = 40;

/** The name of the hidden bookmark on a heading: _ and its text with _ for each space or sign, and a number from the second heading of that name on. */
export function markName(heading: string, taken: (name: string) => boolean): string {
	const name = `_${heading.replace(/[^\p{L}\p{M}\p{N}_]/gu, "_")}`;
	const cut = (length: number) =>
		name
			.slice(0, length)
			.toWellFormed()
			.replace(/\uFFFD$/, "");
	let free = cut(LONGEST);
	for (let number = 1; taken(free); number += 1) {
		free = `${cut(LONGEST - `_${number}`.length)}_${number}`;
	}
	return free;
}
