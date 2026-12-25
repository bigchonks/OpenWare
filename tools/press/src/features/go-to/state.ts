import type { HeadlessSession, PressPlace } from "@openware/tool-sdk/headless";
import { anchorPlace } from "../../model/anchor-place.ts";
import { choice } from "../../model/arguments.ts";
import { bookmarkNamed } from "../../model/bookmarks.ts";
import {
	browseItems,
	ITEM_KINDS,
	type ItemKind,
	isBrowsingMatches,
	lastItem,
	lastSearch,
} from "../../model/browsing.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { commandActions, runCommand } from "../../model/command-actions.ts";
import { threadOfText } from "../../model/commented-text.ts";
import type { CommentThread } from "../../model/comments.ts";
import { bodySelection, currentDocument, select, selection } from "../../model/document.ts";
import { type DocumentItem, itemsOf, shownBookmarks } from "../../model/document-items.ts";
import { headerPlace } from "../../model/header-place.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { markPlace, noteAround } from "../../model/notes.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { comparePassagePlaces } from "../../model/passages.ts";
import { sameWhere } from "../../model/places.ts";
import { inReadingOrder, readingSpot } from "../../model/reading-spots.ts";
import { matchesIn } from "../../model/search.ts";
import { searchPattern } from "../../model/search-pattern.ts";
import {
	compareSpots,
	cursorAt,
	cursorPlace,
	endsOf,
	type Selection,
	type Spot,
	selectionOf,
} from "../../model/selection.ts";
import { selectionEdges } from "../../model/selection-edges.ts";
import { currentLayout, selectedPage } from "../../model/state.ts";
import { t } from "../../text.ts";
import { readTarget, type Target } from "./logic/read-target.ts";

const GO_TO = "edit.go-to";
const NEXT = "edit.browse-next";
const PREVIOUS = "edit.browse-previous";

// Where the cursor is among the items

/** Where the selection starts. */
function selectionStart(document: OpenDocument, selected: Selection): PressPlace {
	if (selected.kind === "text") return endsOf(selected).start;
	return cursorPlace(selected) ?? anchorPlace(document, selected);
}

/** The place in the body that a place beside it belongs to: a note's mark, the text that a comment is on, or for a header where the cursor was before. Any other place is its own. */
function placeInText(document: OpenDocument, place: PressPlace): PressPlace {
	const note = noteAround(document.notes, place.in);
	if (note !== undefined) return markPlace(note);
	const thread = threadOfText(document, place.in);
	if (thread !== undefined) return thread.start;
	if (headerPlace(place.in) === undefined) return place;
	return selectionStart(document, bodySelection());
}

/** The spot that the next item and the one before are counted from: the cursor's own where its text has such items. */
function currentSpot(document: OpenDocument, items: readonly DocumentItem[]): Spot {
	const place = selectionStart(document, selection());
	const isAmongThem = items.some(({ start }) => sameWhere(start.in, place.in));
	const from = isAmongThem ? place : placeInText(document, place);
	return readingSpot(document, from) ?? { paragraph: 0, offset: 0 };
}

/** The items of a kind, and the places among them of the nearest one after the cursor and the nearest before, each past the end of them where there is none. */
interface Surroundings {
	readonly items: readonly DocumentItem[];
	readonly after: number;
	readonly before: number;
}

function pagesAround(): Surroundings {
	const layout = currentLayout();
	const page = selectedPage(layout, selection()) - 1;
	return { items: itemsOf(layout, "Page"), after: page + 1, before: page - 1 };
}

/** Lines and sections hold the cursor, so the one before is the one before that which it is in. */
function isAround(kind: ItemKind): boolean {
	return kind === "Line" || kind === "Section";
}

/** What surrounds the cursor of the items of a kind, or of those of them given. */
function itemsAround(
	kind: ItemKind,
	among: readonly DocumentItem[] = itemsOf(currentLayout(), kind),
): Surroundings {
	const document = currentDocument();
	const found = inReadingOrder(document, among);
	const items = found.map(({ item }) => item);
	const from = currentSpot(document, items);
	const next = found.findIndex(({ spot }) => compareSpots(spot, from) > 0);
	const after = next < 0 ? items.length : next;
	const before = isAround(kind)
		? after - 2
		: found.findLastIndex(({ spot }) => compareSpots(spot, from) < 0);
	return { items, after, before };
}

/** The item so many on from the cursor or back, or as far as there are any; undefined where there is none that way. */
function itemBeside({ items, after, before }: Surroundings, by: number): DocumentItem | undefined {
	if (by > 0) return after < items.length ? (items[after + by - 1] ?? items.at(-1)) : undefined;
	return before >= 0 ? items[Math.max(0, before + by + 1)] : undefined;
}

// Items by name

/** Everyone who wrote in a thread. */
function authorsOf({ first, replies }: CommentThread): string[] {
	return [first, ...replies].map(({ author }) => author);
}

/** The next comment that a reviewer wrote in, going on from the document's start after its end. */
function commentBy(name: string): DocumentItem {
	const wanted = name.toLowerCase();
	const theirs = currentDocument()
		.comments.filter((thread) =>
			authorsOf(thread).some((author) => author.toLowerCase() === wanted),
		)
		.map(({ start }) => ({ start }));
	const around = itemsAround("Comment", theirs);
	const next = itemBeside(around, 1) ?? around.items[0];
	if (next === undefined) throw new Error(t("problem.no-comments-by", { name }));
	return next;
}

function itemNamed(kind: ItemKind, name: string): DocumentItem {
	if (kind === "Comment") return commentBy(name);
	if (kind !== "Bookmark") throw new Error(t("problem.go-to-number"));
	const bookmark = bookmarkNamed(currentDocument(), name);
	if (bookmark === undefined) throw new Error(t("problem.no-bookmark", { name }));
	return bookmark;
}

// Going there

/** The item that is meant, or undefined where the cursor stays. Throws when the document has none of its kind. */
function findItem(kind: ItemKind, target: Target): DocumentItem | undefined {
	if (target.kind === "name") return itemNamed(kind, target.name);
	const around = kind === "Page" ? pagesAround() : itemsAround(kind);
	const { items } = around;
	if (items.length === 0) throw new Error(t(`problem.no-item-${kind}`));
	if (target.kind === "step") return itemBeside(around, target.by);
	return items[target.number - 1] ?? items.at(-1);
}

/** Puts the cursor at the start of an item, or selects one that has an end in the same text. */
function selectItem({ start, end }: DocumentItem): void {
	if (end === undefined || !sameWhere(start.in, end.in)) {
		select(cursorAt(start));
		return;
	}
	const { in: where, paragraph } = start;
	const range = { paragraph, start: start.offset, to: end.paragraph, end: end.offset };
	select(selectionOf({ in: where, ...range }));
}

/** Goes to an item, which Next and Previous then go on from. */
function goToItem(kind: ItemKind, target: Target): void {
	const item = findItem(kind, target);
	if (item !== undefined) selectItem(item);
	browseItems(kind);
}

/** Where the cursor is, as edit.go-to answers it. */
function cursorNow() {
	const selected = selection();
	const { in: where, ...spot } =
		cursorPlace(selected) ?? selectionStart(currentDocument(), selected);
	const place = { page: selectedPage(currentLayout(), selected), ...spot };
	return where === null ? place : { ...place, in: where };
}

function goTo(args: Arguments) {
	const kind = choice(args, "what", { choices: ITEM_KINDS, usual: lastItem() });
	const target = readTarget(args.value ?? "+1");
	if (target === undefined) throw new Error(t("problem.go-to-number"));
	goToItem(kind, target);
	return cursorNow();
}

/** Selects the match after the selection or the one before it, or leaves it where there is none that way. */
function goToMatch(step: 1 | -1): void {
	const document = currentDocument();
	const pattern = searchPattern(lastSearch());
	if (pattern === undefined) return;
	const matches = matchesIn(document, pattern);
	const { start, end } = selectionEdges(document);
	const match =
		step > 0
			? matches.find((each) => comparePassagePlaces(each.start, end) >= 0)
			: matches.findLast((each) => comparePassagePlaces(each.start, start) < 0);
	if (match !== undefined) select(selectionOf(match.range));
}

function browse(step: 1 | -1): void {
	if (isBrowsingMatches()) goToMatch(step);
	else goToItem(lastItem(), { kind: "step", by: step });
}

export const commands: Commands = {
	[GO_TO]: { run: goTo },
	[NEXT]: { run: () => browse(1) },
	[PREVIOUS]: { run: () => browse(-1) },
};

// The interface

/** Goes to what was typed in the Go To tab, or to the next item where nothing was. */
export function goToTyped(session: HeadlessSession, what: ItemKind, typed: string): void {
	const value = typed.trim();
	void runCommand(session, GO_TO, value === "" ? { what } : { what, value });
}

/** Goes to the item of a kind after the cursor or before it. */
export function goBeside(session: HeadlessSession, kind: ItemKind, step: 1 | -1): void {
	browseItems(kind);
	void runCommand(session, step > 0 ? NEXT : PREVIOUS);
}

/** The names that can be typed to go to an item of a kind: the bookmarks or the reviewers of the document. */
export function namesOf(kind: ItemKind): string[] {
	const document = currentDocument();
	if (kind === "Bookmark") return shownBookmarks(document).map(({ name }) => name);
	if (kind === "Comment") return [...new Set(document.comments.flatMap(authorsOf))];
	return [];
}

/** The keys that go to the next item or match, and to the one before. */
export function browseActions(session: HeadlessSession): {
	next: MenuAction;
	previous: MenuAction;
} {
	const { plain } = commandActions(session, { disabled: [], pressed: [] });
	return {
		next: plain(NEXT, t("go-to.next"), "Ctrl+PageDown"),
		previous: plain(PREVIOUS, t("go-to.previous"), "Ctrl+PageUp"),
	};
}
