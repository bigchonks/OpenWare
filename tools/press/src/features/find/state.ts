import type { HeadlessSession, PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { optionalFlag, optionalText } from "../../model/arguments.ts";
import { browseMatches, lastSearch } from "../../model/browsing.ts";
import { carrySelection } from "../../model/carry-selection.ts";
import { chosenFormats, isPlain } from "../../model/chosen-format.ts";
import { type Arguments, type Command, type Commands, Question } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { currentSearch } from "../../model/current-search.ts";
import { applyEdit, currentDocument, isReadOnly, select, selection } from "../../model/document.ts";
import { isDeletedRange } from "../../model/edit-text.ts";
import { type MarkedStretches, markedStretches } from "../../model/marked-stretches.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { type OpenDocument, openDocument } from "../../model/open-document.ts";
import {
	comparePassagePlaces,
	type PassagePlace,
	passagePlace,
	passagesOf,
	rangeInPassage,
} from "../../model/passages.ts";
import { replacedLength, replaceMatches } from "../../model/replace-matches.ts";
import {
	type Match,
	matchBeside,
	matchesIn,
	matchFrom,
	nextMatch,
	type Search,
} from "../../model/search.ts";
import { searchOptions } from "../../model/search-options.ts";
import { plainSearch } from "../../model/search-pattern.ts";
import {
	cursorAt,
	isEmpty,
	type Selection,
	selectionOf,
	type TextSelection,
} from "../../model/selection.ts";
import { type Stretch, selectedStretches, selectionEdges } from "../../model/selection-edges.ts";
import { selectedText } from "../../model/state.ts";
import { isTracking } from "../../model/tracking.ts";
import { t } from "../../text.ts";
import { resultSnippet, type Snippet } from "./logic/result-snippet.ts";

/** The tabs of the Find and Replace dialog. */
export type FindTab = "find" | "replace" | "go-to";

/** Whether the Navigation pane is open on its Results tab. */
const [paneOpen, setPaneOpen] = createSignal(false);
/** How often the pane was asked for, each time putting the cursor in its box. */
const [paneCalls, setPaneCalls] = createSignal(0);
/** What Search document holds. */
const [query, setQuery] = createSignal("");
/** The tab that the Find and Replace dialog shows, or null while it is closed. */
const [findTab, setFindTab] = createSignal<FindTab | null>(null);
/** How often the dialog was asked for, each time putting the cursor in Find what. */
const [dialogCalls, setDialogCalls] = createSignal(0);

export { dialogCalls, findTab, paneCalls, paneOpen, query, setFindTab };

/** Starts a session that has searched for nothing. */
export function startSearch(): void {
	batch(() => {
		setPaneOpen(false);
		setQuery("");
		setFindTab(null);
	});
}

// The selection as a match

function isSamePlace(one: PassagePlace, other: PassagePlace): boolean {
	return comparePassagePlaces(one, other) === 0;
}

/** The match that the selection is, or undefined when it is none. */
function selectedMatch(document: OpenDocument, wanted: Search): Match | undefined {
	const selected = selection();
	if (selected.kind !== "text" || isEmpty(selected)) return undefined;
	const { start, end } = selectionEdges(document);
	const match = matchFrom(document, wanted, start);
	const isSelected =
		match !== undefined && isSamePlace(match.start, start) && isSamePlace(match.end, end);
	return isSelected ? match : undefined;
}

// The Navigation pane's search

const NO_MATCHES: readonly Match[] = [];

/** What the Results tab lists for a text and a document, worked out once for all that ask. */
interface Results {
	readonly document: OpenDocument;
	readonly search: Search | undefined;
	readonly matches: readonly Match[];
	readonly ranges: readonly PressRange[];
	readonly marked: MarkedStretches;
}

let lastResults: Results | undefined;

/** The matches of a search, none while it is too complex to make. */
function matchesOf(document: OpenDocument, wanted: Search | undefined): readonly Match[] {
	try {
		return wanted === undefined ? NO_MATCHES : matchesIn(document, wanted);
	} catch {
		return NO_MATCHES;
	}
}

/** The pane's search, or undefined while its box is empty and for wildcards that make no pattern, which are often typed only in part. */
function paneSearch(): Search | undefined {
	try {
		return query() === "" ? undefined : currentSearch(query());
	} catch {
		return undefined;
	}
}

function readResults(document: OpenDocument, wanted: Search | undefined): Results {
	const matches = matchesOf(document, wanted);
	const ranges = matches.map(({ range }) => range);
	const marked = markedStretches(document, ranges);
	return { document, search: wanted, matches, ranges, marked };
}

function results(): Results {
	const document = currentDocument();
	const wanted = paneSearch();
	if (lastResults?.document !== document || lastResults.search !== wanted) {
		lastResults = readResults(document, wanted);
	}
	return lastResults;
}

/** The Navigation pane's search as the session's state gives it. */
export function searchState() {
	return { open: paneOpen(), results: results().ranges };
}

/** The place of the selected match among the results, or -1. */
export function selectedResult(): number {
	const { document, matches } = results();
	const { start, end } = selectionEdges(document);
	return matches.findIndex(
		(match) => isSamePlace(match.start, start) && isSamePlace(match.end, end),
	);
}

/** Some of the results, each with the text around it. */
export function resultsShown(from: number, to: number): { range: PressRange; snippet: Snippet }[] {
	const { document, matches } = results();
	const passages = passagesOf(document);
	return matches.slice(from, to).map(({ range, start, end }) => {
		const text = passages[start.passage]?.text ?? "";
		return { range, snippet: resultSnippet(text, start.offset, end.offset) };
	});
}

/** What is marked in the document as found by the pane's search. */
export function markedResults(): MarkedStretches {
	return results().marked;
}

/** Searches the document for the pane's text and selects the first match from the selection on. */
function searchFor(text: string): number {
	setQuery(text);
	const wanted = text === "" ? undefined : currentSearch(text);
	if (wanted === undefined) return 0;
	browseMatches(text);
	const document = currentDocument();
	const first = nextMatch(document, wanted, selectionEdges(document).start);
	if (first !== undefined) select(selectionOf(first.range));
	return results().matches.length;
}

/** The text selected within one paragraph, or "" for any other selection. */
export function selectedWords(): string {
	const selected = selection();
	if (selected.kind !== "text" || selected.anchor.paragraph !== selected.head.paragraph) return "";
	return selectedText(currentDocument(), selected);
}

const findPane: Command = {
	run: () =>
		batch(() => {
			setPaneOpen(true);
			setPaneCalls(paneCalls() + 1);
			const words = selectedWords();
			if (words !== "") searchFor(plainSearch(words, searchOptions()));
		}),
};

const search: Command = {
	run: (args) => searchFor(optionalText(args, "text") ?? ""),
};

const hasNoResults = () => results().matches.length === 0;

const searchNext: Command = {
	run() {
		const { document, matches } = results();
		const { end } = selectionEdges(document);
		const following = matches.find(({ start }) => comparePassagePlaces(start, end) >= 0);
		const next = following ?? matches[0];
		if (next !== undefined) select(selectionOf(next.range));
	},
	disabled: hasNoResults,
};

const searchPrevious: Command = {
	run() {
		const { document, matches } = results();
		const { start } = selectionEdges(document);
		const before = matches.findLast((match) => comparePassagePlaces(match.start, start) < 0);
		const previous = before ?? matches.at(-1);
		if (previous !== undefined) select(selectionOf(previous.range));
	},
	disabled: hasNoResults,
};

/** Closes the Navigation pane and ends its search. */
export function closePane(): void {
	batch(() => {
		setPaneOpen(false);
		setQuery("");
	});
}

// Find and Replace

/** The search for a text, which Find Again goes on with. Throws for an empty one without formatting, which nothing matches. */
function startFinding(findWhat: string): Search {
	const wanted = currentSearch(findWhat);
	if (wanted === undefined) throw new Error(t("problem.not-found"));
	browseMatches(findWhat);
	return wanted;
}

/** Selects the next match the way the search goes. Throws when there is none that way. */
function findNext(wanted: Search): PressRange {
	const document = currentDocument();
	const { direction } = searchOptions();
	const next = matchBeside(document, wanted, selectionEdges(document), direction);
	if (next === undefined) throw new Error(t("problem.not-found"));
	select(selectionOf(next.range));
	return next.range;
}

const find: Command = {
	run: (args) => findNext(startFinding(optionalText(args, "findWhat") ?? "")),
};

const findAgain: Command = {
	run: () => findNext(startFinding(lastSearch())),
	disabled: () => lastSearch() === "" && isPlain(chosenFormats().find),
};

/** The place in the text that a place in the passages of a document is. */
function textPlace(document: OpenDocument, { passage: number, offset }: PassagePlace): PressPlace {
	const passage = passagesOf(document)[number];
	if (passage === undefined) return { in: null, paragraph: 1, offset: 0 };
	const { in: where, paragraph, start } = rangeInPassage(passage, offset, offset);
	return { in: where, paragraph, offset: start };
}

/** What is selected once a document has `length` characters where a match was: the next match that is not in them, or else the cursor after them. */
function selectionAfter(
	document: OpenDocument,
	wanted: Search,
	{ match, length }: { readonly match: Match; readonly length: number },
): Selection {
	const { passage, offset } = match.start;
	const end = { passage, offset: offset + length };
	const cursor = cursorAt(textPlace(document, end));
	const { direction } = searchOptions();
	const next = matchBeside(document, wanted, { start: match.start, end }, direction);
	if (next === undefined) return cursor;
	const isInside =
		comparePassagePlaces(next.start, match.start) >= 0 && comparePassagePlaces(next.start, end) < 0;
	return isInside ? cursor : selectionOf(next.range);
}

/** How long what stands in the place of a match is, with what a tracked change leaves of the match. */
function lengthNow(before: OpenDocument, after: OpenDocument, { start, text }: Match): number {
	const lengthIn = (document: OpenDocument) =>
		passagesOf(document)[start.passage]?.text.length ?? 0;
	return text.length + lengthIn(after) - lengthIn(before);
}

function replaceNext(args: Arguments): void {
	const findWhat = optionalText(args, "findWhat") ?? "";
	const replaceWith = optionalText(args, "replaceWith") ?? "";
	const wanted = startFinding(findWhat);
	const document = currentDocument();
	const match = selectedMatch(document, wanted);
	if (match === undefined || isDeletedRange(document, match.range)) {
		findNext(wanted);
		return;
	}
	const pack = replaceMatches(document, [match], replaceWith);
	const changed = openDocument(pack);
	const length = lengthNow(document, changed, match);
	applyEdit({
		name: t("find.replace"),
		pack,
		selection: selectionAfter(changed, wanted, { match, length }),
		repeat: () => replaceNext({ findWhat, replaceWith }),
	});
}

/** The stretches that a replacement of every match is limited to: the selected text, unless that is itself a match. */
function limitsOf(document: OpenDocument, wanted: Search): Stretch[] {
	const selected = selection();
	if (selected.kind === "text" && isEmpty(selected)) return [];
	if (selectedMatch(document, wanted) !== undefined) return [];
	return selectedStretches(document, selected);
}

function isWithin(match: Match, { start, end }: Stretch): boolean {
	return comparePassagePlaces(match.start, start) >= 0 && comparePassagePlaces(match.end, end) <= 0;
}

/** Where a place is once every match before it has given way to another text; one inside a match goes to its end. */
function placeAfter(
	place: PassagePlace,
	replaced: readonly { readonly match: Match; readonly length: number }[],
): PassagePlace {
	let { offset } = place;
	for (const { match, length } of replaced) {
		if (match.start.passage !== place.passage || match.start.offset >= place.offset) continue;
		offset += length - (Math.min(match.end.offset, place.offset) - match.start.offset);
	}
	return { passage: place.passage, offset };
}

/** The selection of a document as it is in the one with every match replaced. */
function movedSelection(
	document: OpenDocument,
	changed: OpenDocument,
	replaced: Parameters<typeof placeAfter>[1],
): Selection {
	const selected = selection();
	if (selected.kind !== "text") return selected;
	const place = (spot: TextSelection["head"]) => {
		const before = passagePlace(document, { in: selected.in, ...spot });
		const { paragraph, offset } = textPlace(changed, placeAfter(before, replaced));
		return { paragraph, offset };
	};
	return { ...selected, anchor: place(selected.anchor), head: place(selected.head), others: [] };
}

/** Whether a selection limits the replacement now. Throws the question whether to go on after it when `rest` does not answer it. */
function isLimited(limits: readonly Stretch[], rest: boolean | undefined): boolean {
	if (limits.length > 0 && rest === undefined) throw new Question(t("find.rest-question"));
	return limits.length > 0 && rest === false;
}

/** Whether a match is on the way that the search goes from the selection. */
function isAhead(match: Match, { start, end }: Stretch): boolean {
	const { direction } = searchOptions();
	if (direction === "Down") return comparePassagePlaces(match.start, start) >= 0;
	return direction === "All" || comparePassagePlaces(match.end, end) <= 0;
}

function replaceAll(args: Arguments): number {
	const findWhat = optionalText(args, "findWhat") ?? "";
	const replaceWith = optionalText(args, "replaceWith") ?? "";
	const rest = optionalFlag(args, "rest");
	const wanted = startFinding(findWhat);
	const document = currentDocument();
	const limits = limitsOf(document, wanted);
	const limited = isLimited(limits, rest);
	const edges = selectionEdges(document);
	const matches = matchesIn(document, wanted).filter(
		(match) =>
			isAhead(match, edges) &&
			!isDeletedRange(document, match.range) &&
			(!limited || limits.some((limit) => isWithin(match, limit))),
	);
	if (matches.length === 0) throw new Error(t("problem.not-found"));
	const replaced = matches.map((match) => ({
		match,
		length: replacedLength(match, replaceWith),
	}));
	const pack = replaceMatches(document, matches, replaceWith);
	applyEdit({
		name: t("find.replace-all"),
		pack,
		selection: isTracking()
			? carrySelection(document, openDocument(pack), selection())
			: movedSelection(document, openDocument(pack), replaced),
		repeat: () => replaceAll({ findWhat, replaceWith, rest: rest ?? true }),
	});
	return matches.length;
}

const isViewing = () => isReadOnly();

export const commands: Commands = {
	"edit.find-pane": findPane,
	"edit.search": search,
	"edit.search-next": searchNext,
	"edit.search-previous": searchPrevious,
	"edit.find": find,
	"edit.find-again": findAgain,
	"edit.replace": { run: replaceNext, disabled: isViewing },
	"edit.replace-all": { run: replaceAll, disabled: isViewing },
};

/** Opens the Find and Replace dialog on one of its tabs, or goes to that tab in the open one. */
function openFindDialog(tab: FindTab): void {
	batch(() => {
		setFindTab(tab);
		setDialogCalls(dialogCalls() + 1);
	});
}

/** What the Search options button of the Navigation pane opens. */
export function paneOptions(): MenuAction[] {
	return [
		{ label: t("find.advanced"), run: () => openFindDialog("find") },
		{ label: t("find.replace"), run: () => openFindDialog("replace") },
	];
}

/** The items of the Edit menu, and the actions of the keys, as the session's state has them now. */
export function findActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const openPane = plain("edit.find-pane", t("find.find"), "Ctrl+F");
	const replace: MenuAction = {
		label: t("find.replace"),
		shortcuts: ["Ctrl+H"],
		run: () => openFindDialog("replace"),
	};
	const goTo: MenuAction = {
		label: t("find.go-to"),
		shortcuts: ["Ctrl+G", "F5"],
		run: () => openFindDialog("go-to"),
	};
	const again = plain("edit.find-again", t("find.again"), "Shift+F4", "Ctrl+Alt+Y");
	return { menu: [openPane, replace, goTo], keys: { openPane, replace, goTo, again } };
}
