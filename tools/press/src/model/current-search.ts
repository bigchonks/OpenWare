import { chosenFormats, isPlain } from "./chosen-format.ts";
import { formatSearch, formatTest } from "./format-search.ts";
import { patternSearch, type Search } from "./search.ts";
import { searchOptions } from "./search-options.ts";
import { searchPattern } from "./search-pattern.ts";

/** Makes the search for a text as the options and the formatting chosen have it now. */
function makeSearch(findWhat: string): Search | undefined {
	const { find: format } = chosenFormats();
	const pattern = searchPattern(findWhat, searchOptions());
	if (isPlain(format)) return pattern && patternSearch(pattern);
	if (findWhat === "") return formatSearch(format);
	return pattern && patternSearch(pattern, formatTest(format));
}

let last: { readonly key: readonly unknown[]; readonly search: Search | undefined } | undefined;

/** The search for a text as the options and the formatting chosen have it now, or undefined when nothing is to be found. The same one is given as long as they stay. Throws a problem for wildcards that make no pattern. */
export function currentSearch(findWhat: string): Search | undefined {
	const key = [findWhat, searchOptions(), chosenFormats().find];
	if (last === undefined || key.some((each, at) => each !== last?.key[at])) {
		last = { key, search: makeSearch(findWhat) };
	}
	return last.search;
}
