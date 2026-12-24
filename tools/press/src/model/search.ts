import type { PressRange } from "@openware/tool-sdk/headless";
import type { OpenDocument } from "./open-document.ts";
import { type Passage, type PassagePlace, passagesOf, rangeInPassage } from "./passages.ts";

/** Text that a search found. */
export interface Match {
	readonly range: PressRange;
	readonly text: string;
	/** Where it stands in the passages of its document. */
	readonly start: PassagePlace;
	readonly end: PassagePlace;
}

/** What a pattern found in the passage with a number, as a match. */
function matchOf(passage: Passage, number: number, found: RegExpExecArray): Match {
	const [text] = found;
	const start = { passage: number, offset: found.index };
	const end = { passage: number, offset: found.index + text.length };
	return { range: rangeInPassage(passage, start.offset, end.offset), text, start, end };
}

/** Every match of a pattern in a document, in reading order. */
export function matchesIn(document: OpenDocument, pattern: RegExp): Match[] {
	return passagesOf(document).flatMap((passage, number) =>
		[...passage.text.matchAll(pattern)].map((found) => matchOf(passage, number, found)),
	);
}

/** The first match in a place's passage from that place on. */
export function matchFrom(
	document: OpenDocument,
	pattern: RegExp,
	{ passage: number, offset }: PassagePlace,
): Match | undefined {
	const passage = passagesOf(document)[number];
	if (passage === undefined) return undefined;
	const from = new RegExp(pattern);
	from.lastIndex = offset;
	const found = from.exec(passage.text);
	return found === null ? undefined : matchOf(passage, number, found);
}

/** The first match from a place on, going on from the document's start after its end. */
export function nextMatch(
	document: OpenDocument,
	pattern: RegExp,
	from: PassagePlace,
): Match | undefined {
	const { length } = passagesOf(document);
	for (let step = 0; step <= length; step += 1) {
		const passage = (from.passage + step) % length;
		const offset = step === 0 ? from.offset : 0;
		const match = matchFrom(document, pattern, { passage, offset });
		if (match !== undefined) return match;
	}
	return undefined;
}
