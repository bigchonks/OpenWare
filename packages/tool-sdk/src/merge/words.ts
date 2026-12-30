import { mergeLists } from "./lists.ts";

/** Words and the spaces between them. */
const words = (text: string): string[] => text.match(/\S+|\s+/g) ?? [];

/** The one stretch of a text that a change replaced. */
interface Stretch {
	from: number;
	to: number;
	text: string;
}

function stretchBetween(before: string, after: string): Stretch {
	const shorter = Math.min(before.length, after.length);
	let from = 0;
	while (from < shorter && before[from] === after[from]) from += 1;
	let same = 0;
	while (same < shorter - from && before.at(-1 - same) === after.at(-1 - same)) same += 1;
	return { from, to: before.length - same, text: after.slice(from, after.length - same) };
}

/** Both changes in one text when they are beside each other, as when two people type in one word. */
function besideEachOther(base: string, mine: Stretch, theirs: Stretch): string | undefined {
	const [first, second] = theirs.from <= mine.from ? [theirs, mine] : [mine, theirs];
	const [before, after] = first.to <= second.from ? [first, second] : [second, first];
	if (before.to > after.from) return undefined;
	const between = base.slice(before.to, after.from);
	return `${base.slice(0, before.from)}${before.text}${between}${after.text}${base.slice(after.to)}`;
}

/** Whether a text is one that people write, and not a number or a code that only makes sense whole. */
const isProse = (text: string) => /\p{L}/u.test(text);

/**
 * Merges two versions of a text: letter by letter where the changes are beside each other, and word
 * by word otherwise. Where both changed the same words, mine are kept.
 */
export function mergeWords(base: string, mine: string, theirs: string): string {
	if (mine === base || mine === theirs) return theirs;
	if (theirs === base) return mine;
	if ([mine, theirs].every(isProse)) {
		const both = besideEachOther(base, stretchBetween(base, mine), stretchBetween(base, theirs));
		if (both !== undefined) return both;
	}
	return mergeLists(words(base), words(mine), words(theirs), {
		key: (word) => word,
		likeness: () => 0,
		merge: (word) => word,
		unique: false,
	}).join("");
}
