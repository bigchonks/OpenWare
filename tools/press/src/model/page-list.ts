/** A page by its number, or p1s2 for page 1 of section 2. */
const PAGE = "(\\d+|p\\d+s\\d+)";
const RANGE = new RegExp(`^${PAGE}(?:\\s*-\\s*${PAGE})?$`, "i");
const IN_SECTION = /^p(\d+)s(\d+)$/i;

/** The place, from 0, of the page that a part of a list names, or -1 for none. */
function placeOf(named: string, sections: readonly number[]): number {
	const [, page, section] = IN_SECTION.exec(named) ?? [];
	if (page === undefined) return Number(named) <= sections.length ? Number(named) - 1 : -1;
	const first = sections.indexOf(Number(section));
	const place = first + Number(page) - 1;
	return first >= 0 && sections[place] === Number(section) ? place : -1;
}

/** The places of the pages that a part of a list names, none where it names no page. */
function placesOf(part: string, sections: readonly number[]): number[] {
	const [, from = "", to = from] = RANGE.exec(part) ?? [];
	if (from === "") return [];
	const [first, last] = [placeOf(from, sections), placeOf(to, sections)];
	if (first < 0 || last < first) return [];
	return Array.from({ length: last - first + 1 }, (_, at) => first + at);
}

/**
 * The places, from 0, of the pages that a list such as 1, 3, 5-12 or p1s2 names, each once, given
 * the number of the section that each page is in. Undefined when it holds anything else.
 */
export function readPageList(text: string, sections: readonly number[]): number[] | undefined {
	const parts = text.split(/[,;]/).map((part) => placesOf(part.trim(), sections));
	if (parts.some((places) => places.length === 0)) return undefined;
	return [...new Set(parts.flat())];
}
