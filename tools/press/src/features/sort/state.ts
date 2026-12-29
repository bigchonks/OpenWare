import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, flag, optionalText } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import type { CommandState } from "../../model/command-actions.ts";
import { languageAt } from "../../model/date-fields.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import type { Change } from "../../model/edit-text.ts";
import { cellOver, gridOf } from "../../model/grid-cells.ts";
import type { HeadingPart } from "../../model/headings.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import {
	LANGUAGE_NAMES,
	type LanguageName,
	languageNamed,
	languageOfTag,
	languageTag,
} from "../../model/proofing-languages.ts";
import type { Selection } from "../../model/selection.ts";
import { shownPieces } from "../../model/shown-pieces.ts";
import { headingsWithText, paragraphsSorted } from "../../model/sort-paragraphs.ts";
import { checkUnmerged, rowsSorted } from "../../model/sort-rows.ts";
import {
	type RowsSource,
	type SortSource,
	sortSource,
	type TextSource,
} from "../../model/sort-source.ts";
import { type ParagraphBlock, paragraphsWithin, type TableBlock } from "../../model/stories.ts";
import { USUAL_LANGUAGE } from "../../model/text-look.ts";
import { t } from "../../text.ts";
import { fieldsOf } from "./logic/fields-of.ts";
import { type SortType, sortedOrder } from "./logic/sorted-order.ts";

const SORT = "format.sort";

export const SORT_TYPES: readonly SortType[] = ["Text", "Number", "Date"];
export const PARAGRAPHS = "Paragraphs";
export const HEADINGS = "Headings";
export const ORDERS = ["Ascending", "Descending"] as const;
export const HEADERS = ["No header row", "Header row"] as const;
export const SEPARATORS = ["Tabs", "Commas", "Other"] as const;

/** The most keys that a sort has. */
const MOST_KEYS = 3;
/** The most fields that the dialog lists to sort by. */
const MOST_FIELDS = 63;
const USUAL_OTHER = "-";
const FIELD = /^Field ([1-9]\d*)$/;
const COLUMN = /^Column ([1-9]\d*)$/;
/** What a paragraph's text holds in the place of an object. */
const OBJECTS = /\uFFFC/g;

/** One key to sort by, as the command takes it and a row of the dialog shows it. */
export interface KeySettings {
	readonly sortBy: string;
	readonly type: SortType;
	readonly order: (typeof ORDERS)[number];
}

/** What the Sort Text dialog and its options set, by the names that the command takes. */
export interface SortSettings extends KeySettings {
	readonly thenBy: readonly KeySettings[];
	readonly header: (typeof HEADERS)[number];
	readonly separator: (typeof SEPARATORS)[number];
	readonly otherSeparator: string;
	readonly columnOnly: boolean;
	readonly caseSensitive: boolean;
	/** The name of a language, or the tag of one that is not listed. */
	readonly language: string;
}

/** What a command sorts, once its settings tell how that is made up. */
interface Sorting {
	readonly count: number;
	/** What each of the things to sort has for a key, or undefined where there is nothing by its name. */
	textsBy(name: string): readonly string[] | undefined;
	rearrange(order: readonly number[], selected: Selection): Change;
}

// Arguments

function keySettings(args: Arguments, usual: string | undefined): KeySettings {
	const sortBy = optionalText(args, "sortBy") ?? usual;
	if (sortBy === undefined) throw new Error(t("problem.sort-keys"));
	return {
		sortBy,
		type: choice(args, "type", { choices: SORT_TYPES, usual: "Text" }),
		order: choice(args, "order", { choices: ORDERS, usual: "Ascending" }),
	};
}

function laterKeys({ thenBy = [] }: Arguments): KeySettings[] {
	if (!Array.isArray(thenBy) || thenBy.length >= MOST_KEYS) {
		throw new Error(t("problem.sort-keys"));
	}
	return thenBy.map((each: unknown) => {
		if (typeof each !== "object" || each === null) throw new Error(t("problem.sort-keys"));
		return keySettings({ ...each }, undefined);
	});
}

function otherSeparatorOf(args: Arguments): string {
	const separator = optionalText(args, "otherSeparator") ?? USUAL_OTHER;
	if ([...separator].length === 1) return separator;
	throw new Error(t("problem.one-character", { name: t("sort.other-separator") }));
}

/** The language of the first text of what is sorted, as the dialog shows it. */
function ownLanguage(document: OpenDocument, source: SortSource): string {
	const [first] =
		source.kind === "text"
			? source.paragraphs
			: (source.table.rows[source.top]?.cells.flatMap(({ story }) => story.paragraphs) ?? []);
	const tag = first && languageAt(document, first, 0);
	return (tag && languageOfTag(tag)) ?? tag ?? "English (United Kingdom)";
}

function languageOf(args: Arguments, own: string): string {
	const language = optionalText(args, "language") ?? own;
	if (language === own || languageNamed(language) !== undefined) return language;
	throw new Error(t("problem.no-language", { language }));
}

function settingsOf(document: OpenDocument, source: SortSource, args: Arguments): SortSettings {
	return {
		...keySettings(args, source.kind === "text" ? PARAGRAPHS : "Column 1"),
		thenBy: laterKeys(args),
		header: choice(args, "header", { choices: HEADERS, usual: "No header row" }),
		separator: choice(args, "separator", { choices: SEPARATORS, usual: "Tabs" }),
		otherSeparator: otherSeparatorOf(args),
		columnOnly: flag(args, "columnOnly"),
		caseSensitive: flag(args, "caseSensitive"),
		language: languageOf(args, ownLanguage(document, source)),
	};
}

// What is sorted

function textOf(document: OpenDocument, paragraph: ParagraphBlock): string {
	const pieces = shownPieces(document, paragraph);
	return pieces
		.map(({ text }) => text)
		.join("")
		.replace(OBJECTS, "");
}

function hasHeader({ header }: Pick<SortSettings, "header">): boolean {
	return header === "Header row";
}

/** How many paragraphs or rows stay first as the header. */
function headerCount(settings: SortSettings): number {
	return hasHeader(settings) ? 1 : 0;
}

type SeparatorSettings = Pick<SortSettings, "separator" | "otherSeparator">;

function separatorOf({ separator, otherSeparator }: SeparatorSettings): string {
	return { Tabs: "\t", Commas: ",", Other: otherSeparator }[separator];
}

/** What moves as one while paragraphs are sorted: each of them, or each heading with all under it. */
function unitsOf(
	document: OpenDocument,
	source: TextSource,
	{ sortBy }: SortSettings,
): HeadingPart[] {
	if (sortBy === HEADINGS) return headingsWithText(document, source);
	return source.paragraphs.map((block): HeadingPart => [block]);
}

/** The field with a name in each of some texts, empty where one has fewer, or undefined where none has it. */
function fieldTexts(
	texts: readonly string[],
	name: string,
	separator: string,
): string[] | undefined {
	const at = Number(FIELD.exec(name)?.[1]) - 1;
	const fields = texts.map((text) => fieldsOf(text, separator)[at]);
	if (fields.every((field) => field === undefined)) return undefined;
	return fields.map((field) => field ?? "");
}

function sortingText(document: OpenDocument, source: TextSource, settings: SortSettings): Sorting {
	if (settings.columnOnly) throw new Error(t("problem.sort-column"));
	const paragraphs = source.paragraphs.slice(headerCount(settings));
	const units = unitsOf(document, { ...source, paragraphs }, settings);
	const texts = units.map(([first]) => textOf(document, first));
	/** The names of the whole texts: headings only where there are some and they are what moves. */
	const wholes =
		settings.sortBy === HEADINGS && units.length > 0 ? [PARAGRAPHS, HEADINGS] : [PARAGRAPHS];
	return {
		count: units.length,
		textsBy: (name) =>
			wholes.includes(name) ? texts : fieldTexts(texts, name, separatorOf(settings)),
		rearrange: (order, selected) => paragraphsSorted(document, units, { order, selected }),
	};
}

/** The text of the cell over a column of a table's row, both from 0, or undefined where the row has none there. */
function cellText(
	document: OpenDocument,
	table: TableBlock,
	row: number,
	column: number,
): string | undefined {
	const cell = cellOver(gridOf(table), row, column)?.cell;
	return (
		cell &&
		paragraphsWithin(cell.story)
			.map((each) => textOf(document, each))
			.join("\n")
	);
}

/** How many columns the grid of a table has. */
function columnCount(table: TableBlock): number {
	return gridOf(table).reduce((most, row) => Math.max(most, (row.at(-1)?.right ?? -1) + 1), 0);
}

/** The texts of the header row over each column. */
function headerTexts(document: OpenDocument, { table, top }: RowsSource): string[] {
	return Array.from({ length: columnCount(table) }, (_, column) =>
		(cellText(document, table, top, column) ?? "").trim(),
	);
}

/** The column, from 0, that a name stands for: its header's text or its number. Not a number for any other name. */
function columnNamed(name: string, headers: readonly string[]): number {
	const named = name === "" ? -1 : headers.indexOf(name);
	return named >= 0 ? named : Number(COLUMN.exec(name)?.[1]) - 1;
}

function sortingRows(document: OpenDocument, source: RowsSource, settings: SortSettings): Sorting {
	const { table, bottom } = source;
	const top = source.top + headerCount(settings);
	const rows = Array.from({ length: bottom - top + 1 }, (_, index) => top + index);
	checkUnmerged(table, top, bottom);
	const headers = hasHeader(settings) ? headerTexts(document, source) : [];
	const textsBy = (name: string) => {
		const column = columnNamed(name, headers);
		if (!(column < columnCount(table))) return undefined;
		return rows.map((row) => cellText(document, table, row, column) ?? "");
	};
	return {
		count: rows.length,
		textsBy,
		rearrange: (order, selected) =>
			rowsSorted(document, source, { top, order, selected, isColumnOnly: settings.columnOnly }),
	};
}

// The command

function sourceNow(): SortSource | undefined {
	return isReadOnly() ? undefined : sortSource(currentDocument());
}

/** The tag of the language whose alphabet is used: that of new documents for one that nobody knows. */
function alphabetTag(language: string): string {
	const name = languageNamed(language);
	if (name !== undefined) return languageTag(name);
	try {
		Intl.getCanonicalLocales(language);
		return language;
	} catch {
		return USUAL_LANGUAGE;
	}
}

function orderOf(sorting: Sorting, settings: SortSettings): number[] {
	const keys = [settings, ...settings.thenBy].map(({ sortBy, type, order }) => {
		const texts = sorting.textsBy(sortBy);
		if (texts === undefined) throw new Error(t("problem.sort-by", { name: sortBy }));
		return { type, isDescending: order === "Descending", texts };
	});
	const alphabet = {
		language: alphabetTag(settings.language),
		isCaseSensitive: settings.caseSensitive,
	};
	return sortedOrder(sorting.count, keys, alphabet);
}

/** Sorts what is selected, as one step to undo, and tells how many paragraphs or rows that was. */
function sort(args: Arguments): number {
	const document = currentDocument();
	const source = sourceNow();
	if (source === undefined) return 0;
	const settings = settingsOf(document, source, args);
	const sorting =
		source.kind === "text"
			? sortingText(document, source, settings)
			: sortingRows(document, source, settings);
	const order = orderOf(sorting, settings);
	const change = sorting.rearrange(order, selection());
	if (order.some((from, at) => from !== at)) {
		applyEdit({ ...change, name: t("sort.sort"), repeat: () => void sort(args) });
	}
	return sorting.count;
}

/** What the Sort Text dialog shows once some settings are typed in it. */
export function shownSort(typed: Arguments): SortSettings {
	const document = currentDocument();
	const source = sortSource(document);
	if (source === undefined) throw new Error(t("problem.sort-nothing"));
	return settingsOf(document, source, typed);
}

const format: Command = {
	run: sort,
	disabled: () => sourceNow() === undefined,
	dialog: (typed) => ({ ...shownSort(typed) }),
};

export const commands: Commands = { [SORT]: format };

// The interface

/** A name to sort by with what the dialog shows for it. */
export interface SortChoice {
	readonly value: string;
	readonly label: string;
}

const [isSorting, setIsSorting] = createSignal(false);

export { isSorting };

export function closeSortDialog(): void {
	setIsSorting(false);
}

/** The item that opens the Sort Text dialog, as the session's state has it now. */
export function sortAction(state: CommandState): MenuAction {
	return {
		label: t("sort.sort"),
		disabled: state.disabled.includes(SORT),
		run: () => setIsSorting(true),
	};
}

function fieldChoices(
	document: OpenDocument,
	source: TextSource,
	settings: SeparatorSettings,
): SortChoice[] {
	const separator = separatorOf(settings);
	const counts = source.paragraphs.map((block) => {
		return fieldsOf(textOf(document, block), separator).length;
	});
	const count = counts.reduce((most, each) => Math.max(most, each), 1);
	const fields = Array.from({ length: Math.min(count, MOST_FIELDS) }, (_, index) => ({
		value: `Field ${index + 1}`,
		label: t("sort.field", { number: index + 1 }),
	}));
	return [
		{ value: PARAGRAPHS, label: t("sort.paragraphs") },
		{ value: HEADINGS, label: t("sort.headings") },
		...fields,
	];
}

/** The columns of a table, which show as the text over them while it has a header row. */
function columnChoices(
	document: OpenDocument,
	source: RowsSource,
	settings: Pick<SortSettings, "header">,
): SortChoice[] {
	return headerTexts(document, source).map((text, index) => {
		const name = t("sort.column", { number: index + 1 });
		return {
			value: `Column ${index + 1}`,
			label: hasHeader(settings) && text !== "" ? text : name,
		};
	});
}

/** What the dialog offers to sort by for some settings. */
export function sortChoices(settings: SortSettings): SortChoice[] {
	const document = currentDocument();
	const source = sortSource(document);
	if (source === undefined) return [];
	return source.kind === "text"
		? fieldChoices(document, source, settings)
		: columnChoices(document, source, settings);
}

/** The column of a table that cells are selected in, as a name to sort by, or undefined where they are in several or none. */
export function selectedColumn(): string | undefined {
	const source = sortSource(currentDocument());
	if (source?.kind !== "rows" || source.selected === undefined) return undefined;
	const { left, right } = source.selected;
	return left === right ? `Column ${left + 1}` : undefined;
}

/** The languages that the dialog offers: the text's own first where it is not a listed one. */
export function sortLanguages(): string[] {
	const document = currentDocument();
	const source = sortSource(document);
	const own = source === undefined ? undefined : ownLanguage(document, source);
	const isListed = own === undefined || languageNamed(own) !== undefined;
	return isListed ? LANGUAGE_NAMES : [own, ...LANGUAGE_NAMES];
}

/** A language as the dialog writes it: one that is not listed by its tag. */
export function languageLabel(language: string): string {
	const name: LanguageName | undefined = languageNamed(language);
	return name === undefined ? language : t(`language.${name}`);
}

/** Sorts as the dialog says and closes it. On a problem it stays open and shows that. */
export async function acceptSort(session: HeadlessSession, settings: SortSettings): Promise<void> {
	try {
		await session.run(SORT, { ...settings });
		closeSortDialog();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}
