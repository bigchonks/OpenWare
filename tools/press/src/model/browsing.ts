import { batch, createSignal } from "solid-js";

/** The kinds of item that Go To goes to, as edit.go-to names them. */
export const ITEM_KINDS = [
	"Page",
	"Section",
	"Line",
	"Bookmark",
	"Comment",
	"Footnote",
	"Endnote",
	"Field",
	"Table",
	"Graphic",
	"Equation",
	"Heading",
] as const;

export type ItemKind = (typeof ITEM_KINDS)[number];

/** What was searched for last, or "" before anything was. */
const [lastSearch, setLastSearch] = createSignal("");
/** The kind of item that Go To went to last. */
const [lastItem, setLastItem] = createSignal<ItemKind>("Page");
/** Whether the last thing done was a search, so that Next and Previous go through its matches and not the items. */
const [isBrowsingMatches, setIsBrowsingMatches] = createSignal(false);

export { isBrowsingMatches, lastItem, lastSearch };

/** Starts a session that has searched for nothing and gone to no item. */
export function startBrowsing(): void {
	batch(() => {
		setLastSearch("");
		browseItems("Page");
	});
}

/** Has Next and Previous go through the matches of a text. */
export function browseMatches(text: string): void {
	batch(() => {
		setLastSearch(text);
		setIsBrowsingMatches(true);
	});
}

/** Has Next and Previous go through the items of a kind. */
export function browseItems(kind: ItemKind): void {
	batch(() => {
		setLastItem(kind);
		setIsBrowsingMatches(false);
	});
}
