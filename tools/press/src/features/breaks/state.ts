import type { HeadlessSession, PressObjectKind, PressRange } from "@openware/tool-sdk/headless";
import { requiredChoice } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import {
	applyEdit,
	currentDocument,
	isReadOnly,
	selection,
	typingFormat,
} from "../../model/document.ts";
import { holdsObject } from "../../model/drawing.ts";
import { COLUMN_BREAK, PAGE_BREAK, textRuns, WRAPPING_BREAK } from "../../model/edit-inline.ts";
import { endSection } from "../../model/edit-sections.ts";
import { type Change, replaceRange } from "../../model/edit-text.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { openDocument } from "../../model/open-document.ts";
import { isCell, isInBody } from "../../model/places.ts";
import { cursorAt, rangeOf } from "../../model/selection.ts";
import { splitTable } from "../../model/split-table.ts";
import { t } from "../../text.ts";

const PAGE = "insert.page-break";
const COLUMN = "layout.column-break";
const WRAPPING = "layout.text-wrapping-break";
const SECTION = "layout.section-break";

const KINDS = ["next-page", "continuous", "even-page", "odd-page"] as const;

type Kind = (typeof KINDS)[number];

/** What w:type calls each way a section starts. */
const STARTS: Readonly<Record<Kind, string>> = {
	"next-page": "nextPage",
	continuous: "continuous",
	"even-page": "evenPage",
	"odd-page": "oddPage",
};

/** The objects that a break goes before while they are selected; the others leave it no place. */
const BEFORE_KINDS: readonly PressObjectKind[] = ["picture", "chart", "equation"];

/** The start of a range as a range of its own. */
function startOf(range: PressRange): PressRange {
	return { ...range, to: range.paragraph, end: range.start };
}

/** The text that a break takes the place of, empty at a cursor and before a selected object, or undefined where none can go. */
function breakRange(): PressRange | undefined {
	const selected = selection();
	if (selected.kind === "text") return rangeOf(selected);
	if (selected.kind === "cells") {
		return rangeOf(cursorAt({ in: selected.anchor, paragraph: 1, offset: 0 }));
	}
	const [name] = selected.names;
	const found = currentDocument().drawings.find(({ drawing }) => holdsObject(drawing, name));
	if (found === undefined || !BEFORE_KINDS.includes(found.drawing.kind)) return undefined;
	const { paragraph, offset } = found;
	const { number } = paragraph;
	return { in: paragraph.story.where, paragraph: number, start: offset, to: number, end: offset };
}

/** Whether no break can go where the selection is: while Viewing, and outside the body. */
function hasNoPlace(): boolean {
	const range = breakRange();
	return isReadOnly() || range === undefined || !isInBody(range.in);
}

/** Ends a page or a column in place of a range, or in a table above the row it is in. */
function endPage(range: PressRange, code: string): Change {
	const document = currentDocument();
	if (!isCell(range.in)) return replaceRange(document, range, `${code}\n`, typingFormat());
	const { pack } = replaceRange(document, range, "");
	const place = { in: range.in, paragraph: range.paragraph, offset: range.start };
	return splitTable(openDocument(pack), place, textRuns(code, undefined));
}

/** Splits the paragraph at the start of a range, or the table around it, and tells the number of the paragraph before the split. */
function splitText(range: PressRange): Change & { readonly paragraph: number } {
	const document = currentDocument();
	const { paragraph } = range;
	if (isCell(range.in)) {
		return splitTable(document, { in: range.in, paragraph, offset: range.start }, []);
	}
	return { ...replaceRange(document, startOf(range), "\n", typingFormat()), paragraph };
}

/** Starts a section before a range. */
function startSection(range: PressRange, kind: Kind): Change {
	const { pack, selection: cursor, paragraph } = splitText(range);
	return { pack: endSection(openDocument(pack), paragraph, STARTS[kind]), selection: cursor };
}

/** Makes a command that puts a break in place of a range, `read` telling from its arguments how. */
function breakCommand(
	name: () => string,
	read: (args: Arguments) => (range: PressRange) => Change,
): Command {
	const apply = (change: (range: PressRange) => Change) => {
		const range = hasNoPlace() ? undefined : breakRange();
		if (range === undefined) return;
		applyEdit({ ...change(range), name: name(), repeat: () => apply(change) });
	};
	return { run: (args) => apply(read(args)), disabled: hasNoPlace };
}

export const commands: Commands = {
	[PAGE]: breakCommand(
		() => t("breaks.page-break"),
		() => (range) => endPage(range, PAGE_BREAK),
	),
	[COLUMN]: breakCommand(
		() => t("breaks.column-break"),
		() => (range) => endPage(range, COLUMN_BREAK),
	),
	[WRAPPING]: breakCommand(
		() => t("breaks.text-wrapping-break"),
		() => (range) => replaceRange(currentDocument(), range, WRAPPING_BREAK, typingFormat()),
	),
	[SECTION]: breakCommand(
		() => t("breaks.section-break"),
		(args) => {
			const kind = requiredChoice(args, "kind", KINDS);
			return (range) => startSection(range, kind);
		},
	),
};

/** The names of the kinds of section break in the Breaks menu. */
function kindName(kind: Kind): string {
	switch (kind) {
		case "next-page":
			return t("breaks.next-page");
		case "continuous":
			return t("breaks.continuous");
		case "even-page":
			return t("breaks.even-page");
		case "odd-page":
			return t("breaks.odd-page");
	}
}

/** The items of the Insert and Layout menus and the actions of the keys, as the session's state has them now. */
export function breakActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const page = plain(PAGE, t("breaks.page"), "Ctrl+Enter");
	const column = plain(COLUMN, t("breaks.column"), "Ctrl+Shift+Enter");
	const wrapping = plain(WRAPPING, t("breaks.text-wrapping"));
	const sections = KINDS.map((kind) => ({
		...plain(SECTION, kindName(kind)),
		run: () => void runCommand(session, SECTION, { kind }),
	}));
	const menu: MenuAction = {
		label: t("breaks.menu"),
		disabled: page.disabled,
		submenu: [
			{ label: t("breaks.page-breaks"), group: [page, column, wrapping] },
			{ label: t("breaks.section-breaks"), group: sections },
		],
	};
	return {
		insert: { ...page, label: t("breaks.page-break") },
		menu,
		keys: { page, column },
	};
}
