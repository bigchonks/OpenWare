import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { choice, optionalText } from "../../model/arguments.ts";
import {
	nextCharacter,
	nextWord,
	previousCharacter,
	previousWord,
} from "../../model/boundaries.ts";
import type { Command, Commands } from "../../model/command.ts";
import { objectNamed, objectsDeleted } from "../../model/delete-objects.ts";
import { hasSeveralRanges, rangesDeleted } from "../../model/delete-ranges.ts";
import {
	applyEdit,
	currentDocument,
	isReadOnly,
	select,
	selection,
	typingFormat,
} from "../../model/document.ts";
import { emptyCells, replaceCells } from "../../model/edit-cells.ts";
import { cleanText } from "../../model/edit-inline.ts";
import { selectedUnit, wholeCellsDeleted } from "../../model/edit-table.ts";
import {
	type Change,
	indentParagraph,
	leaveLevel,
	loosenParagraph,
	replaceRange,
} from "../../model/edit-text.ts";
import { readInline } from "../../model/inline.ts";
import type { AnchoredDrawing, OpenDocument } from "../../model/open-document.ts";
import { option } from "../../model/options.ts";
import { placeholderAt } from "../../model/placeholders.ts";
import { isCell, lengthOf, paragraphAt } from "../../model/places.ts";
import {
	type CellSelection,
	cursorAt,
	endsOf,
	isEmpty,
	rangeOf,
	type TextSelection,
} from "../../model/selection.ts";
import type { ParagraphBlock } from "../../model/stories.ts";
import { goToNextCell } from "../../model/table-cells.ts";
import { applyTyping } from "../../model/typing.ts";
import { t } from "../../text.ts";

const TARGETS = ["character-after", "character-before", "word-after", "word-before"] as const;

type Target = (typeof TARGETS)[number];

function paragraphOf(document: OpenDocument, selected: TextSelection): ParagraphBlock {
	return paragraphAt(document, { in: selected.in, ...selected.head });
}

/** What a key does at a cursor instead of typing its character, or undefined when it types it. */
function keyChange(
	document: OpenDocument,
	selected: TextSelection,
	text: string,
): Change | undefined {
	if (!isEmpty(selected)) return undefined;
	const paragraph = paragraphOf(document, selected);
	const isListed = document.looks.paragraph(paragraph).list !== undefined;
	const length = lengthOf(paragraph);
	if (text === "\n" && isListed && length === 0) return leaveLevel(document, paragraph);
	const indents = text === "\t" && selected.head.offset === 0 && (isListed || length > 0);
	return indents ? indentParagraph(document, paragraph) : undefined;
}

/** The characters after a cursor that text typed there takes the place of in overtype mode, up to the end of the paragraph. */
function overtypedRange(document: OpenDocument, cursor: TextSelection, typed: string): PressRange {
	const range = rangeOf(cursor);
	const { text, pieces } = readInline(paragraphOf(document, cursor).element);
	const deleted = pieces.filter(({ change }) => change === "deleted");
	const isDeleted = (offset: number) =>
		deleted.some((piece) => piece.start <= offset && offset < piece.start + piece.text.length);
	const count = typed.includes("\n") ? 0 : [...typed].length;
	let { end } = range;
	let passed = 0;
	while (passed < count && end < text.length) {
		if (!isDeleted(end)) passed += 1;
		end = nextCharacter(text, end);
	}
	return { ...range, end };
}

/** What typed text takes the place of: the placeholder that the cursor is in, the selected text, or in overtype mode what follows the cursor. */
function typingRange(document: OpenDocument, selected: TextSelection, text: string): PressRange {
	const isText = !/^[\t\n]/.test(text);
	const placeholder = isText ? placeholderAt(document, selected) : undefined;
	if (placeholder !== undefined) return placeholder;
	const isOvertyped = option("overtype") && isEmpty(selected);
	return isOvertyped ? overtypedRange(document, selected, text) : rangeOf(selected);
}

/** The cursor before a selection that typing leaves as it is. */
function cursorBefore(selected: TextSelection): TextSelection {
	return cursorAt(endsOf(selected).start);
}

function typeText(document: OpenDocument, selected: TextSelection, text: string): void {
	if (text === "\t" && isCell(selected.in)) {
		goToNextCell();
		return;
	}
	const target = option("typingReplaces") || isEmpty(selected) ? selected : cursorBefore(selected);
	const change =
		keyChange(document, target, text) ??
		replaceRange(document, typingRange(document, target, text), text, typingFormat());
	applyTyping(change, text, typeOverSelection);
}

/** Types text in the first of the selected cells, in place of what they all hold where typing replaces that; a tab goes to the next cell. */
function typeOverCells(
	document: OpenDocument,
	{ cells, anchor }: CellSelection,
	text: string,
): void {
	if (text === "\t") goToNextCell();
	else if (!option("typingReplaces")) {
		typeText(document, cursorAt({ in: cells[0] ?? anchor, paragraph: 1, offset: 0 }), text);
	} else applyTyping(replaceCells(document, cells, text, typingFormat()), text, typeOverSelection);
}

/** The text that typing with an object selected goes to: the end of its own, or in place of one in line. */
function textOfObject({ stories, paragraph, offset, drawing }: AnchoredDrawing, name: string) {
	const story = stories.get(name);
	const last = story?.paragraphs.at(-1);
	if (story !== undefined && last !== undefined) {
		const end = { paragraph: last.number, offset: lengthOf(last) };
		return { in: story.where, anchor: end, head: end };
	}
	if (drawing.wrapping !== "in-line" || drawing.name !== name) return undefined;
	const { number } = paragraph;
	return {
		in: paragraph.story.where,
		anchor: { paragraph: number, offset },
		head: { paragraph: number, offset: offset + 1 },
	};
}

/** Types text at the cursor, in place of the selected text or cells' text, or into the object selected. */
function typeOverSelection(text: string): void {
	const document = currentDocument();
	const selected = selection();
	if (selected.kind === "text") {
		typeText(document, selected, text);
		return;
	}
	if (selected.kind === "cells") {
		typeOverCells(document, selected, text);
		return;
	}
	const [name = "", ...others] = selected.names;
	const found = others.length === 0 ? objectNamed(document, name) : undefined;
	const place = found && textOfObject(found.anchored, name);
	if (place !== undefined) typeText(document, { kind: "text", ...place }, text);
}

const type: Command = {
	run(args) {
		const text = cleanText(optionalText(args, "text") ?? "");
		if (text !== "") typeOverSelection(text);
	},
	disabled: () => isReadOnly(),
};

/** The paragraph next to one, or undefined at the text's edge and beside a table. */
function neighbour({ story, number }: ParagraphBlock, step: 1 | -1): ParagraphBlock | undefined {
	const at = story.blocks.findIndex(
		(block) => block.kind === "paragraph" && block.number === number,
	);
	const beside = story.blocks[at + step];
	return beside?.kind === "paragraph" ? beside : undefined;
}

/** What Delete, or with Ctrl held, takes after a cursor. */
function rangeAfter(
	paragraph: ParagraphBlock,
	{ in: where, paragraph: number, offset: start }: PressPlace,
	step: (text: string, offset: number) => number,
): PressRange | undefined {
	const { text } = readInline(paragraph.element);
	const from = { in: where, paragraph: number, start };
	if (start < text.length) return { ...from, to: number, end: step(text, start) };
	return neighbour(paragraph, 1) && { ...from, to: number + 1, end: 0 };
}

/** What Backspace, or with Ctrl held, takes before a cursor. */
function rangeBefore(
	paragraph: ParagraphBlock,
	{ in: where, paragraph: to, offset: end }: PressPlace,
	step: (text: string, offset: number) => number,
): PressRange | undefined {
	const { text } = readInline(paragraph.element);
	const until = { in: where, to, end };
	if (end > 0) return { ...until, paragraph: to, start: step(text, end) };
	const before = neighbour(paragraph, -1);
	return before && { ...until, paragraph: to - 1, start: lengthOf(before) };
}

/** What each key deletes from a cursor: nothing at the text's edge and beside a table. */
const RANGES: Readonly<
	Record<Target, (paragraph: ParagraphBlock, place: PressPlace) => PressRange | undefined>
> = {
	"character-after": (paragraph, place) => rangeAfter(paragraph, place, nextCharacter),
	"character-before": (paragraph, place) => rangeBefore(paragraph, place, previousCharacter),
	"word-after": (paragraph, place) => rangeAfter(paragraph, place, nextWord),
	"word-before": (paragraph, place) => rangeBefore(paragraph, place, previousWord),
};

/** Deletes a range. Where a tracked change keeps its text, Backspace leaves the cursor before that and Delete after it. */
function deleteRange(document: OpenDocument, range: PressRange, target: Target): Change {
	const { pack, selection: after } = replaceRange(document, range, "");
	const { in: where, paragraph, start: offset } = range;
	const isBefore = target.endsWith("before");
	return { pack, selection: isBefore ? cursorAt({ in: where, paragraph, offset }) : after };
}

function deletion(
	document: OpenDocument,
	selected: TextSelection,
	target: Target,
): Change | undefined {
	if (hasSeveralRanges(selected)) return rangesDeleted(document, selected);
	if (!isEmpty(selected)) return deleteRange(document, rangeOf(selected), target);
	const paragraph = paragraphOf(document, selected);
	const isAtStart = selected.head.offset === 0 && target.endsWith("before");
	const loosened = isAtStart ? loosenParagraph(document, paragraph) : undefined;
	if (loosened !== undefined) return loosened;
	const range = RANGES[target](paragraph, { in: selected.in, ...selected.head });
	return range && deleteRange(document, range, target);
}

/** What a key deletes of what is selected, or `target` at a cursor. */
function changeByKey(target: Target): Change | undefined {
	const document = currentDocument();
	const selected = selection();
	if (selected.kind === "objects") return objectsDeleted(document, selected.names);
	return selected.kind === "cells"
		? cellsDeletion(document, selected, target)
		: deletion(document, selected, target);
}

/** What a key deletes of selected cells: Backspace takes whole rows, columns and tables away, and otherwise their text goes. */
function cellsDeletion(document: OpenDocument, selected: CellSelection, target: Target): Change {
	const whole = target === "character-before" ? wholeCellsDeleted(selected) : undefined;
	return whole ?? { pack: emptyCells(document, selected.cells), selection: selected };
}

/** Whether some cells of a table are selected and no whole rows or columns, for which Backspace asks what to delete. */
export function asksWhatToDelete(): boolean {
	const selected = selection();
	return !isReadOnly() && selected.kind === "cells" && selectedUnit(selected) === "cell";
}

/** Deletes what is selected, or `target` at a cursor. */
function deleteSelection(target: Target): void {
	const change = changeByKey(target);
	if (change === undefined) return;
	// Text that a tracked change deleted before is only passed by.
	if (change.pack === currentDocument().pack) select(change.selection);
	else applyEdit({ ...change, name: t("change.delete"), repeat: () => deleteSelection(target) });
}

const remove: Command = {
	run: (args) =>
		deleteSelection(choice(args, "what", { choices: TARGETS, usual: "character-after" })),
	disabled: () => isReadOnly(),
};

export const commands: Commands = { "text.type": type, "text.delete": remove };
