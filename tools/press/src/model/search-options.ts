import { createSignal } from "solid-js";
import { choice, optionalFlag } from "./arguments.ts";
import type { Arguments } from "./command.ts";

/** The ways a search goes: All goes on from the start after the end, and the others stop there. */
export const DIRECTIONS = ["All", "Down", "Up"] as const;

export type Direction = (typeof DIRECTIONS)[number];

/** The search options that are on or off. */
export const SEARCH_SWITCHES = [
	...(["matchCase", "wholeWords", "wildcards", "prefix", "suffix"] as const),
	...(["ignorePunctuation", "ignoreSpace"] as const),
] as const;

export type SearchSwitch = (typeof SEARCH_SWITCHES)[number];

/** How every search is made, by the names edit.find-options takes. */
export interface SearchOptions extends Readonly<Record<SearchSwitch, boolean>> {
	readonly direction: Direction;
}

export const USUAL_OPTIONS: SearchOptions = {
	direction: "All",
	matchCase: false,
	wholeWords: false,
	wildcards: false,
	prefix: false,
	suffix: false,
	ignorePunctuation: false,
	ignoreSpace: false,
};

const [searchOptions, setSearchOptions] = createSignal(USUAL_OPTIONS);

export { searchOptions, setSearchOptions };

/** The search options with those that arguments give. Throws for a value that an option cannot have. */
export function optionsWith(args: Arguments): SearchOptions {
	const before = searchOptions();
	const switches = SEARCH_SWITCHES.map(
		(name) => [name, optionalFlag(args, name) ?? before[name]] as const,
	);
	const direction = choice(args, "direction", { choices: DIRECTIONS, usual: before.direction });
	return { ...before, ...Object.fromEntries(switches), direction };
}
