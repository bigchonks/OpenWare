import type { HeadlessSession, PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { optionalFlag, optionalText } from "../../model/arguments.ts";
import { type Arguments, type Command, type Commands, Question } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, mode, select, selection } from "../../model/document.ts";
import { holdsObject } from "../../model/drawing.ts";
import { cleanText } from "../../model/edit-inline.ts";
import { replaceRange } from "../../model/edit-text.ts";
import type { PlacedLine } from "../../model/layout.ts";
import { offsetToX } from "../../model/lines.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { type OpenDocument, openDocument } from "../../model/open-document.ts";
import {
	comparePassagePlaces,
	type PassagePlace,
	passagePlace,
	passagesOf,
	rangeInPassage,
} from "../../model/passages.ts";
import { lengthOf, storyAt } from "../../model/places.ts";
import { replaceRanges } from "../../model/replace-ranges.ts";
import { type Match, matchesIn, matchFrom, nextMatch } from "../../model/search.ts";
import { plainSearch, replacementFor, searchPattern } from "../../model/search-pattern.ts";
import { isEmpty, rangeOf, type Selection, type TextSelection } from "../../model/selection.ts";
import { selectedText } from "../../model/state.ts";
import type { XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { resultSnippet, type Snippet } from "./logic/result-snippet.ts";

/** The tabs of the Find and Replace dialog. */
export type FindTab = "find" | "replace";

/** Whether the Navigation pane is open on its Results tab. */
const [paneOpen, setPaneOpen] = createSignal(false);
/** How often the pane was asked for, each time putting the cursor in its box. */
const [paneCalls, setPaneCalls] = createSignal(0);
/** What Search document holds. */
const [query, setQuery] = createSignal("");
/** What was searched for last, or "" before anything was. */
const [lastSearch, setLastSearch] = createSignal("");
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
		setLastSearch("");
		setFindTab(null);
	});
}

// Where searches start

/** A stretch of the document between two places. */
interface Stretch {
	readonly start: PassagePlace;
	readonly end: PassagePlace;
}

function stretchOf(document: OpenDocument, range: PressRange): Stretch {
	const { in: where, paragraph, start, to, end } = range;
	return {
		start: passagePlace(document, { in: where, paragraph, offset: start }),
		end: passagePlace(document, { in: where, paragraph: to, offset: end }),
	};
}

/** All of a text. */
function wholeStory(document: OpenDocument, where: PressRange["in"]): PressRange {
	const { paragraphs } = storyAt(document, where);
	const last = paragraphs.at(-1);
	const end = last === undefined ? 0 : lengthOf(last);
	return { in: where, paragraph: 1, start: 0, to: paragraphs.length, end };
}

/** The selected text, cell by cell where cells are; a cursor is an empty stretch, and objects are none. */
function selectedStretches(document: OpenDocument, selected: Selection): Stretch[] {
	if (selected.kind === "text") return [stretchOf(document, rangeOf(selected))];
	if (selected.kind === "objects") return [];
	return selected.cells.map((cell) => stretchOf(document, wholeStory(document, cell)));
}

/** The place in the text that the first selected object is anchored at, or the document's start. */
function anchorPlace(document: OpenDocument, selected: Selection): PressPlace {
	const [name] = selected.kind === "objects" ? selected.names : [];
	const anchored = document.drawings.find(({ drawing }) => holdsObject(drawing, name));
	if (anchored === undefined) return { in: null, paragraph: 1, offset: 0 };
	const { paragraph, offset } = anchored;
	return { in: paragraph.story.where, paragraph: paragraph.number, offset };
}

/** Where the selection starts and ends: both the cursor's place while nothing is selected. */
function selectionEdges(document: OpenDocument): Stretch {
	const selected = selection();
	const stretches = selectedStretches(document, selected);
	const [first] = stretches;
	const last = stretches.at(-1);
	if (first !== undefined && last !== undefined) return { start: first.start, end: last.end };
	const anchor = passagePlace(document, anchorPlace(document, selected));
	return { start: anchor, end: anchor };
}

function selectionOf({ in: where, paragraph, start, to, end }: PressRange): TextSelection {
	return {
		kind: "text",
		in: where,
		anchor: { paragraph, offset: start },
		head: { paragraph: to, offset: end },
	};
}

function isSamePlace(one: PassagePlace, other: PassagePlace): boolean {
	return comparePassagePlaces(one, other) === 0;
}

/** The match that the selection is, or undefined when it is none. */
function selectedMatch(document: OpenDocument, pattern: RegExp): Match | undefined {
	const selected = selection();
	if (selected.kind !== "text" || isEmpty(selected)) return undefined;
	const { start, end } = selectionEdges(document);
	const match = matchFrom(document, pattern, start);
	const isSelected =
		match !== undefined && isSamePlace(match.start, start) && isSamePlace(match.end, end);
	return isSelected ? match : undefined;
}

// The Navigation pane's search

const NO_MATCHES: readonly Match[] = [];

/** What the Results tab lists for a text and a document, worked out once for all that ask. */
interface Results {
	readonly document: OpenDocument;
	readonly text: string;
	readonly matches: readonly Match[];
	readonly ranges: readonly PressRange[];
	/** The parts of each paragraph that are in a match. */
	readonly inParagraph: ReadonlyMap<XmlElement, readonly LineStretch[]>;
}

/** A stretch of a paragraph's characters. */
interface LineStretch {
	readonly start: number;
	readonly end: number;
}

let lastResults: Results | undefined;

/** Each paragraph that a range is in, with the part of it that the range covers. */
function coveredParagraphs(document: OpenDocument, range: PressRange): [XmlElement, LineStretch][] {
	const { paragraphs } = storyAt(document, range.in);
	return paragraphs.slice(range.paragraph - 1, range.to).map((paragraph) => {
		const start = paragraph.number === range.paragraph ? range.start : 0;
		const end = paragraph.number === range.to ? range.end : lengthOf(paragraph);
		return [paragraph.element, { start, end }];
	});
}

function readResults(document: OpenDocument, text: string): Results {
	const pattern = searchPattern(text);
	const matches = pattern === undefined ? NO_MATCHES : matchesIn(document, pattern);
	const ranges = matches.map(({ range }) => range);
	const inParagraph = new Map<XmlElement, LineStretch[]>();
	for (const [element, stretch] of ranges.flatMap((range) => coveredParagraphs(document, range))) {
		const known = inParagraph.get(element);
		if (known === undefined) inParagraph.set(element, [stretch]);
		else known.push(stretch);
	}
	return { document, text, matches, ranges, inParagraph };
}

function results(): Results {
	const document = currentDocument();
	const text = query();
	if (lastResults?.document !== document || lastResults.text !== text) {
		lastResults = readResults(document, text);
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

/** The parts of a line that are in a match of the pane's search, from the left edge of its column. */
export function matchAreas({ box: { block, line } }: PlacedLine) {
	const stretches = results().inParagraph.get(block.element) ?? [];
	return stretches
		.filter(({ start, end }) => start < line.end && end > line.start)
		.map(({ start, end }) => {
			const left = offsetToX(line, Math.max(line.start, start));
			return { left, width: offsetToX(line, Math.min(line.end, end)) - left };
		});
}

/** Searches the document for the pane's text and selects the first match from the selection on. */
function searchFor(text: string): number {
	setQuery(text);
	const pattern = searchPattern(text);
	if (pattern === undefined) return 0;
	setLastSearch(text);
	const document = currentDocument();
	const first = nextMatch(document, pattern, selectionEdges(document).start);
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
			if (words !== "") searchFor(plainSearch(words));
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

/** The pattern of a text to find, which Find Again goes on with. Throws for an empty one, which nothing matches. */
function startFinding(findWhat: string): RegExp {
	const pattern = searchPattern(findWhat);
	if (pattern === undefined) throw new Error(t("problem.not-found"));
	setLastSearch(findWhat);
	return pattern;
}

/** Selects the next match after the selection. Throws when the document has none. */
function findNext(pattern: RegExp): PressRange {
	const document = currentDocument();
	const next = nextMatch(document, pattern, selectionEdges(document).end);
	if (next === undefined) throw new Error(t("problem.not-found"));
	select(selectionOf(next.range));
	return next.range;
}

const find: Command = {
	run: (args) => findNext(startFinding(optionalText(args, "findWhat") ?? "")),
};

const findAgain: Command = {
	run: () => findNext(startFinding(lastSearch())),
	disabled: () => lastSearch() === "",
};

/** The text that takes the place of a match. */
function newText({ text }: Match, replaceWith: string): string {
	return cleanText(replacementFor(replaceWith, text));
}

/** What is selected once a match has given way to `length` characters: the next match that is not in them, or else the cursor after them. */
function selectionAfter(
	document: OpenDocument,
	pattern: RegExp,
	{ match, length, cursor }: { match: Match; length: number; cursor: Selection },
): Selection {
	const { passage, offset } = match.start;
	const end = { passage, offset: offset + length };
	const next = nextMatch(document, pattern, end);
	if (next === undefined) return cursor;
	const isInside =
		comparePassagePlaces(next.start, match.start) >= 0 && comparePassagePlaces(next.start, end) < 0;
	return isInside ? cursor : selectionOf(next.range);
}

function replaceNext(args: Arguments): void {
	const findWhat = optionalText(args, "findWhat") ?? "";
	const replaceWith = optionalText(args, "replaceWith") ?? "";
	const pattern = startFinding(findWhat);
	const document = currentDocument();
	const match = selectedMatch(document, pattern);
	if (match === undefined) {
		findNext(pattern);
		return;
	}
	const text = newText(match, replaceWith);
	const { pack, selection: cursor } = replaceRange(document, match.range, text);
	const changed = openDocument(pack);
	applyEdit({
		name: t("find.replace"),
		pack,
		selection: selectionAfter(changed, pattern, { match, length: text.length, cursor }),
		repeat: () => replaceNext({ findWhat, replaceWith }),
	});
}

/** The stretches that a replacement of every match is limited to: the selected text, unless that is itself a match. */
function limitsOf(document: OpenDocument, pattern: RegExp): Stretch[] {
	const selected = selection();
	if (selected.kind === "text" && isEmpty(selected)) return [];
	if (selectedMatch(document, pattern) !== undefined) return [];
	return selectedStretches(document, selected);
}

function isWithin(match: Match, { start, end }: Stretch): boolean {
	return comparePassagePlaces(match.start, start) >= 0 && comparePassagePlaces(match.end, end) <= 0;
}

/** Where a place is once every match before it has given way to another text; one inside a match goes to its end. */
function placeAfter(
	place: PassagePlace,
	replaced: readonly { readonly match: Match; readonly text: string }[],
): PassagePlace {
	let { offset } = place;
	for (const { match, text } of replaced) {
		if (match.start.passage !== place.passage || match.start.offset >= place.offset) continue;
		offset += text.length - (Math.min(match.end.offset, place.offset) - match.start.offset);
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
		const { passage, offset } = placeAfter(
			passagePlace(document, { in: selected.in, ...spot }),
			replaced,
		);
		const holder = passagesOf(changed)[passage];
		const { paragraph, start } =
			holder === undefined ? { paragraph: 1, start: 0 } : rangeInPassage(holder, offset, offset);
		return { paragraph, offset: start };
	};
	return { ...selected, anchor: place(selected.anchor), head: place(selected.head) };
}

/** Whether a selection limits the replacement now. Throws the question whether to go on after it when `rest` does not answer it. */
function isLimited(limits: readonly Stretch[], rest: boolean | undefined): boolean {
	if (limits.length > 0 && rest === undefined) throw new Question(t("find.rest-question"));
	return limits.length > 0 && rest === false;
}

function replaceAll(args: Arguments): number {
	const findWhat = optionalText(args, "findWhat") ?? "";
	const replaceWith = optionalText(args, "replaceWith") ?? "";
	const rest = optionalFlag(args, "rest");
	const pattern = startFinding(findWhat);
	const document = currentDocument();
	const limits = limitsOf(document, pattern);
	const limited = isLimited(limits, rest);
	const matches = matchesIn(document, pattern).filter(
		(match) => !limited || limits.some((limit) => isWithin(match, limit)),
	);
	if (matches.length === 0) throw new Error(t("problem.not-found"));
	const replaced = matches.map((match) => ({
		match,
		range: match.range,
		text: newText(match, replaceWith),
	}));
	const pack = replaceRanges(document, replaced);
	applyEdit({
		name: t("find.replace-all"),
		pack,
		selection: movedSelection(document, openDocument(pack), replaced),
		repeat: () => replaceAll({ findWhat, replaceWith, rest: rest ?? true }),
	});
	return matches.length;
}

const isViewing = () => mode() === "Viewing";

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
export function searchOptions(): MenuAction[] {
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
	const again = plain("edit.find-again", t("find.again"), "Shift+F4", "Ctrl+Alt+Y");
	return { menu: [openPane, replace], keys: { openPane, replace, again } };
}
