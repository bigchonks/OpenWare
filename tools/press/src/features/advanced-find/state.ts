import type { HeadlessSession, PressRange } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { availableStyles } from "../../model/apply-style.ts";
import {
	choice,
	optionalFlag,
	optionalSettings,
	optionalText,
	requiredChoice,
} from "../../model/arguments.ts";
import { browseMatches } from "../../model/browsing.ts";
import {
	type ChosenFormat,
	chooseFormat,
	chosenFormats,
	FORMAT_BOXES,
	type FormatBox,
	isPlain,
	startFormats,
} from "../../model/chosen-format.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { runCommand } from "../../model/command-actions.ts";
import { currentSearch } from "../../model/current-search.ts";
import { describeFormat } from "../../model/describe-format.ts";
import {
	currentDocument,
	hasSelection,
	openings,
	select,
	selection,
} from "../../model/document.ts";
import { findNamed } from "../../model/find-named.ts";
import { PLAIN_SETTINGS, settingsGiven } from "../../model/given-paragraph.ts";
import { type MarkedStretches, markedStretches } from "../../model/marked-stretches.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { isBlank, type OpenDocument } from "../../model/open-document.ts";
import type { ShownSettings } from "../../model/paragraph-settings.ts";
import { comparePassagePlaces } from "../../model/passages.ts";
import { type Match, matchesIn, type Search } from "../../model/search.ts";
import {
	optionsWith,
	searchOptions,
	setSearchOptions,
	USUAL_OPTIONS,
} from "../../model/search-options.ts";
import { selectionOfAll } from "../../model/selection.ts";
import { selectedStretches } from "../../model/selection-edges.ts";
import { textSettings } from "../../model/text-settings.ts";
import { t } from "../../text.ts";
import { type DocumentPart, partOf } from "./logic/part-of.ts";
import { specialCodes } from "./logic/special-codes.ts";

const OPTIONS = "edit.find-options";
const FORMAT = "edit.find-format";
const FIND_IN = "edit.find-in";
const READING = "edit.reading-highlight";

/** Where Find In looks. */
const PLACES = [
	...(["Main Document", "Current Selection", "Headers and Footers"] as const),
	...(["Text Boxes", "Footnotes", "Endnotes", "Comments"] as const),
] as const;

type Place = (typeof PLACES)[number];

/** The search whose matches stay marked, and which of the documents opened it was made in. */
interface Reading {
	readonly search: Search;
	readonly opening: number;
}

/** The dialogs that the Format menu opens. */
type FormatDialogKind = "font" | "paragraph" | "style";

/** A dialog of the Format menu that is open. */
interface FormatDialog {
	readonly kind: FormatDialogKind;
	readonly box: FormatBox;
	/** Goes back to where the menu was opened from. */
	leave(): void;
}

const [reading, setReading] = createSignal<Reading | null>(null);
const [formatDialog, setFormatDialog] = createSignal<FormatDialog | null>(null);
/** Whether the dialog shows the search options. */
const [isExpanded, setIsExpanded] = createSignal(false);

export { formatDialog, isExpanded, searchOptions, setIsExpanded };

/** Starts a session that searches as usual and has nothing marked. */
export function startAdvancedFind(): void {
	batch(() => {
		setSearchOptions(USUAL_OPTIONS);
		startFormats();
		setReading(null);
		setFormatDialog(null);
		setIsExpanded(false);
	});
}

// Search options

const findOptions: Command = {
	run: (args) => {
		setSearchOptions(optionsWith(args));
	},
	dialog: (typed) => ({ ...optionsWith(typed) }),
};

// Formatting

/** The font settings that arguments give, or none where they set nothing. */
function fontGiven(args: Arguments): Pick<ChosenFormat, "font"> {
	const font = optionalSettings(args, "font");
	if (font === undefined) return {};
	const settings = textSettings(font, currentDocument().looks.theme);
	return settings.length === 0 ? {} : { font };
}

function paragraphGiven(args: Arguments): Pick<ChosenFormat, "paragraph"> {
	const paragraph = settingsGiven(optionalSettings(args, "paragraph") ?? {});
	return Object.keys(paragraph).length === 0 ? {} : { paragraph };
}

function styleGiven(args: Arguments): Pick<ChosenFormat, "style"> {
	const name = optionalText(args, "style");
	if (name === undefined) return {};
	const style = findNamed(availableStyles(currentDocument()), name.trim());
	if (style === undefined) throw new Error(t("problem.no-style", { name }));
	return { style: style.name };
}

function highlightGiven(args: Arguments): Pick<ChosenFormat, "highlight"> {
	const highlight = optionalFlag(args, "highlight");
	return highlight === undefined ? {} : { highlight };
}

const KINDS = ["font", "paragraph", "style", "highlight"] as const;

const findFormat: Command = {
	run(args) {
		const box = requiredChoice(args, "box", FORMAT_BOXES);
		const given = {
			...fontGiven(args),
			...paragraphGiven(args),
			...styleGiven(args),
			...highlightGiven(args),
		};
		const isGiven = (kind: string) =>
			KINDS.some((each) => each === kind && args[each] !== undefined);
		const before = Object.entries(chosenFormats()[box]).filter(([kind]) => !isGiven(kind));
		const hasAny = KINDS.some(isGiven);
		chooseFormat(box, hasAny ? { ...Object.fromEntries(before), ...given } : undefined);
	},
};

// Finding every match

/** The search that arguments ask for. Throws where nothing is to be found. */
function searchGiven(args: Arguments): Search {
	const findWhat = optionalText(args, "findWhat") ?? "";
	const search = currentSearch(findWhat);
	if (search === undefined) throw new Error(t("problem.not-found"));
	return search;
}

/** Tells which matches are in a place. */
function placeTest(document: OpenDocument, place: Place): (match: Match) => boolean {
	if (place !== "Current Selection") return ({ range }) => partOf(range.in) === place;
	const stretches = selectedStretches(document, selection());
	return (match) =>
		stretches.some(
			({ start, end }) =>
				comparePassagePlaces(match.start, start) >= 0 && comparePassagePlaces(match.end, end) <= 0,
		);
}

const findIn: Command = {
	run(args) {
		const place = choice(args, "where", { choices: PLACES, usual: "Main Document" });
		const search = searchGiven(args);
		const document = currentDocument();
		const ranges = matchesIn(document, search)
			.filter(placeTest(document, place))
			.map(({ range }) => range);
		const selected = selectionOfAll(ranges);
		if (selected === undefined) throw new Error(t("problem.not-found"));
		browseMatches(optionalText(args, "findWhat") ?? "");
		select(selected);
		return ranges.length;
	},
};

// Reading highlight

/** What stays marked in a document. */
interface Marked {
	readonly document: OpenDocument;
	readonly reading: Reading | null;
	readonly ranges: readonly PressRange[];
	readonly stretches: MarkedStretches;
}

let lastMarked: Marked | undefined;

/** The matches of a search that marks a document, none while it is too complex to make. */
function rangesMarked(document: OpenDocument, marking: Reading | null): PressRange[] {
	if (marking === null || marking.opening !== openings()) return [];
	try {
		return matchesIn(document, marking.search).map(({ range }) => range);
	} catch {
		return [];
	}
}

/** What stays marked now, worked out once for all that ask. */
function marked(): Marked {
	const document = currentDocument();
	const marking = reading();
	if (lastMarked?.document !== document || lastMarked.reading !== marking) {
		const ranges = rangesMarked(document, marking);
		const stretches = markedStretches(document, ranges);
		lastMarked = { document, reading: marking, ranges, stretches };
	}
	return lastMarked;
}

/** The matches that Reading Highlight marks, as the session's state gives them. */
export function readingHighlight(): readonly PressRange[] {
	return marked().ranges;
}

/** The stretches of the paragraphs that Reading Highlight marks. */
export function markedForReading(): MarkedStretches {
	return marked().stretches;
}

const readingCommand: Command = {
	run(args) {
		const on = optionalFlag(args, "on") ?? true;
		if (!on) {
			setReading(null);
			return 0;
		}
		const search = searchGiven(args);
		const count = matchesIn(currentDocument(), search).length;
		setReading({ search, opening: openings() });
		return count;
	},
};

export const commands: Commands = {
	[OPTIONS]: findOptions,
	[FORMAT]: findFormat,
	[FIND_IN]: findIn,
	[READING]: readingCommand,
};

// The interface

/** Changes some of the search options. */
export function changeOptions(session: HeadlessSession, changed: Arguments): void {
	void runCommand(session, OPTIONS, changed);
}

/** Whether a box has formatting. */
export function hasFormat(box: FormatBox): boolean {
	return !isPlain(chosenFormats()[box]);
}

/** What shows under a box of the formatting chosen for it, or "" for none. */
export function formatText(box: FormatBox): string {
	return describeFormat(chosenFormats()[box]);
}

/** Takes the formatting of a box away. */
export function clearFormat(session: HeadlessSession, box: FormatBox): void {
	void runCommand(session, FORMAT, { box });
}

/** What the Format menu offers for a box. `leave` goes back to the box from the dialog that an item opens. */
export function formatActions(
	session: HeadlessSession,
	box: FormatBox,
	leave: () => void,
): MenuAction[] {
	const opening = (kind: FormatDialogKind, label: string): MenuAction => ({
		label,
		run: () => setFormatDialog({ kind, box, leave }),
	});
	const { highlight } = chosenFormats()[box];
	return [
		opening("font", t("font.font")),
		opening("paragraph", t("paragraph.title")),
		opening("style", t("styles.style")),
		{
			label: t("advanced-find.highlight"),
			checked: highlight === true,
			run: () => {
				void runCommand(session, FORMAT, { box, highlight: highlight !== true });
				leave();
			},
		},
	];
}

/** The settings that a dialog of the Format menu opens with. */
export function formatOpened(): ChosenFormat {
	const open = formatDialog();
	return open === null ? {} : chosenFormats()[open.box];
}

/** Paragraph settings that are all blank. */
const BLANK_SETTINGS = Object.fromEntries(
	Object.keys(PLAIN_SETTINGS).map((name) => [name, null]),
) as ShownSettings;

/** What the Paragraph dialog of the Format menu shows once some settings are typed into it. */
export function shownParagraph(typed: Arguments): ShownSettings {
	return { ...BLANK_SETTINGS, ...typed };
}

/** The names of the styles that text can be found by. */
export function styleNames(): string[] {
	return availableStyles(currentDocument()).map(({ name }) => name);
}

/** Closes the dialog of the Format menu. */
export function closeFormat(): void {
	const open = formatDialog();
	setFormatDialog(null);
	open?.leave();
}

/** Gives the box what was chosen in a dialog of the Format menu. On a problem that stays open and shows it. */
export async function acceptFormat(session: HeadlessSession, given: Arguments): Promise<void> {
	const open = formatDialog();
	if (open === null) return;
	try {
		await session.run(FORMAT, { box: open.box, ...given });
		closeFormat();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}

/** What the Special menu offers for a box, each putting its code in through `insert`. */
export function specialActions(box: FormatBox, insert: (code: string) => void): MenuAction[] {
	return specialCodes(box).map(([name, code]) => ({
		label: t(`advanced-find.code-${name}`),
		detail: code,
		run: () => insert(code),
	}));
}

/** Runs a command on every match, telling how many there are. */
export type RunOnAll = (
	command: string,
	args: Arguments,
	describe: (count: number) => string,
) => void;

/** What the Reading Highlight menu offers. */
export function readingActions(run: RunOnAll, canSearch: boolean): MenuAction[] {
	return [
		{
			label: t("advanced-find.highlight-all"),
			disabled: !canSearch,
			run: () => run(READING, {}, (count) => t("advanced-find.highlighted", { count })),
		},
		{
			label: t("advanced-find.clear-highlighting"),
			disabled: reading() === null,
			run: () => run(READING, { on: false }, () => ""),
		},
	];
}

/** The places that Find In can look in: the parts of the document that hold text, and what is selected. */
function placesNow(): Place[] {
	const filled = currentDocument().stories.filter((story) => !isBlank(story));
	const parts = new Set<DocumentPart>(filled.map(({ where }) => partOf(where)));
	return PLACES.filter((place) => {
		if (place === "Current Selection") return hasSelection();
		return place === "Main Document" || parts.has(place);
	});
}

/** What the Find In menu offers. */
export function findInActions(run: RunOnAll): MenuAction[] {
	return placesNow().map((place) => ({
		label: t(`advanced-find.in-${place}`),
		run: () => run(FIND_IN, { where: place }, (count) => t("advanced-find.selected", { count })),
	}));
}
