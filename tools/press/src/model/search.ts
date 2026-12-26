import type { PressRange } from "@openware/tool-sdk/headless";
import type { OpenDocument } from "./open-document.ts";
import {
	comparePassagePlaces,
	type Passage,
	type PassagePlace,
	passagesOf,
	rangeInPassage,
} from "./passages.ts";
import type { Direction } from "./search-options.ts";
import { itemEnd } from "./searched-items.ts";
import { type FoundText, findText, type SearchedText, type TextPattern } from "./text-pattern.ts";

/** Text that a search found. */
export interface Match {
	readonly range: PressRange;
	/** Its text as a search reads it. */
	readonly text: string;
	/** What the groups of the wildcards found in it. */
	readonly groups: readonly string[];
	/** Where it stands in the passages of its document. */
	readonly start: PassagePlace;
	readonly end: PassagePlace;
}

/** What is looked for in a document. */
export interface Search {
	/** The first thing found in the passage with a number from an offset on. */
	find(document: OpenDocument, passage: number, from: number): FoundText | undefined;
}

function matchOf(passage: Passage, number: number, { start, end, groups }: FoundText): Match {
	return {
		range: rangeInPassage(passage, start, end),
		text: passage.searched.slice(start, end),
		groups,
		start: { passage: number, offset: start },
		end: { passage: number, offset: end },
	};
}

/** The first match in a place's passage from that place on. */
export function matchFrom(
	document: OpenDocument,
	search: Search,
	{ passage: number, offset }: PassagePlace,
): Match | undefined {
	const passage = passagesOf(document)[number];
	const found = passage && search.find(document, number, offset);
	return found && matchOf(passage, number, found);
}

/** Every match in a document, in reading order. */
export function matchesIn(document: OpenDocument, search: Search): Match[] {
	return passagesOf(document).flatMap((_, passage) => {
		const matches: Match[] = [];
		let match = matchFrom(document, search, { passage, offset: 0 });
		while (match !== undefined) {
			matches.push(match);
			match = matchFrom(document, search, match.end);
		}
		return matches;
	});
}

/** The first match from a place on, going on from the document's start after its end. */
export function nextMatch(
	document: OpenDocument,
	search: Search,
	from: PassagePlace,
): Match | undefined {
	const { length } = passagesOf(document);
	for (let step = 0; step <= length; step += 1) {
		const passage = (from.passage + step) % length;
		const offset = step === 0 ? from.offset : 0;
		const match = matchFrom(document, search, { passage, offset });
		if (match !== undefined) return match;
	}
	return undefined;
}

/** The match that a search goes to from a selection: the one after it, or the one before it for Up. Only All goes on from the other end of the document. */
export function matchBeside(
	document: OpenDocument,
	search: Search,
	{ start, end }: { readonly start: PassagePlace; readonly end: PassagePlace },
	direction: Direction,
): Match | undefined {
	if (direction === "Up") {
		return matchesIn(document, search).findLast(
			(match) => comparePassagePlaces(match.start, start) < 0,
		);
	}
	const next = nextMatch(document, search, end);
	const isPast = next !== undefined && comparePassagePlaces(next.start, end) < 0;
	return direction === "Down" && isPast ? undefined : next;
}

/** Whether a range of a document is wanted, such as for its formatting. */
export type RangeTest = (document: OpenDocument, range: PressRange) => boolean;

/** Looks for a pattern, leaving out what does not pass a test. */
export function patternSearch(pattern: TextPattern, isWanted?: RangeTest): Search {
	const find: Search["find"] = (document, number, from) => {
		const passage = passagesOf(document)[number];
		if (passage === undefined) return undefined;
		const source: SearchedText = {
			text: passage.searched,
			itemEnd: (item, at) => itemEnd(document, number, item, at),
		};
		let found = findText(pattern, source, from);
		while (found !== undefined && isWanted !== undefined) {
			if (isWanted(document, rangeInPassage(passage, found.start, found.end))) return found;
			found = findText(pattern, source, found.start + 1);
		}
		return found;
	};
	return { find };
}

/** Looks for stretches of a passage, as `read` finds them. */
export function stretchSearch(
	read: (document: OpenDocument, passage: Passage) => readonly Omit<FoundText, "groups">[],
): Search {
	const known = new WeakMap<Passage, ReturnType<typeof read>>();
	return {
		find(document, number, from) {
			const passage = passagesOf(document)[number];
			if (passage === undefined) return undefined;
			const stretches = known.get(passage) ?? read(document, passage);
			known.set(passage, stretches);
			const next = stretches.find(({ end }) => end > from);
			return next && { ...next, start: Math.max(from, next.start), groups: [] };
		},
	};
}
