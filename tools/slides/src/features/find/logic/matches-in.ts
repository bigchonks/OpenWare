/** What to look for, and what counts as a match. */
export interface Search {
	readonly findWhat: string;
	/** Whether a match has the same capitals. */
	readonly matchCase: boolean;
	/** Whether a match is a whole word, or several. */
	readonly wholeWords: boolean;
}

/** Where a match is in its text. */
interface Match {
	readonly start: number;
	readonly end: number;
}

/** A character that words are made of. */
const IN_WORD = /[\p{L}\p{M}\p{N}_]/u;

/** The text without its capitals, each character as long as it was, so that offsets stay. */
function withoutCapitals(text: string): string {
	const characters = [...text].map((character) => {
		const small = character.toLowerCase();
		return small.length === character.length ? small : character;
	});
	return characters.join("");
}

/** Whether no word goes on past either end of a match. Two code units hold any character. */
function isWhole(text: string, { start, end }: Match): boolean {
	const before = [...text.slice(Math.max(0, start - 2), start)].at(-1) ?? "";
	const [after = ""] = text.slice(end, end + 2);
	return !IN_WORD.test(before) && !IN_WORD.test(after);
}

/** The matches in a text that start at `from` or later, in order, none of which overlap. */
export function matchesIn(
	text: string,
	{ findWhat, matchCase, wholeWords }: Search,
	from = 0,
): Match[] {
	if (findWhat === "") return [];
	const searched = matchCase ? text : withoutCapitals(text);
	const wanted = matchCase ? findWhat : withoutCapitals(findWhat);
	const matches: Match[] = [];
	let start = searched.indexOf(wanted, from);
	while (start !== -1) {
		const match = { start, end: start + wanted.length };
		const counts = !wholeWords || isWhole(text, match);
		if (counts) matches.push(match);
		start = searched.indexOf(wanted, counts ? match.end : start + 1);
	}
	return matches;
}
