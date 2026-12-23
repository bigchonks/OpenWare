import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, optionalText } from "../../model/arguments.ts";
import {
	nextCharacter,
	nextWord,
	previousCharacter,
	previousWord,
} from "../../model/boundaries.ts";
import type { Command, Commands } from "../../model/command.ts";
import {
	applyEdit,
	currentDocument,
	mode,
	select,
	selection,
	typingFormat,
} from "../../model/document.ts";
import type { Drawing } from "../../model/drawing.ts";
import { cleanText } from "../../model/edit-inline.ts";
import {
	type Change,
	deleteObject,
	endList,
	indentParagraph,
	loosenParagraph,
	replaceRange,
} from "../../model/edit-text.ts";
import { readInline } from "../../model/inline.ts";
import type { AnchoredDrawing, OpenDocument } from "../../model/open-document.ts";
import { lengthOf, paragraphAt, storyAt, type Where } from "../../model/places.ts";
import { isEmpty, rangeOf, type TextSelection } from "../../model/selection.ts";
import { rangeText } from "../../model/state.ts";
import type { ParagraphBlock } from "../../model/stories.ts";
import { t } from "../../text.ts";

const TARGETS = ["character-after", "character-before", "word-after", "word-before"] as const;

type Target = (typeof TARGETS)[number];

/** How long after a letter the next one still belongs to the same change, in milliseconds. */
const TYPING_PAUSE = 1000;

/** Where and when the last letter was typed, and all that was typed in its change. */
let lastLetter:
	| { readonly at: TextSelection; readonly time: number; readonly typed: string }
	| undefined;

function paragraphOf(document: OpenDocument, selected: TextSelection): ParagraphBlock {
	return paragraphAt(document, { in: selected.in, ...selected.head });
}

/** Selects what the cell after the one a cursor is in holds, or leaves it in the table's last cell. */
function goToNextCell(document: OpenDocument, where: Where): void {
	if (where === null || !("table" in where)) return;
	const around = storyAt(document, where.in ?? null);
	const cells = (around.tables[where.table - 1]?.rows ?? [])
		.flatMap((row) => row.cells)
		.filter((cell) => !cell.continues);
	const here = storyAt(document, where);
	const next = cells[cells.findIndex((cell) => cell.story === here) + 1]?.story;
	const last = next?.paragraphs.at(-1);
	if (next === undefined || last === undefined) return;
	select({
		kind: "text",
		in: next.where,
		anchor: { paragraph: 1, offset: 0 },
		head: { paragraph: last.number, offset: lengthOf(last) },
	});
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
	if (text === "\n" && isListed && length === 0) return endList(document, paragraph);
	const indents = text === "\t" && selected.head.offset === 0 && (isListed || length > 0);
	return indents ? indentParagraph(document, paragraph) : undefined;
}

/** What the change that a letter goes on with has typed so far, or undefined for one that starts its own. */
function typedBefore(selected: TextSelection, text: string): string | undefined {
	if (lastLetter?.at !== selected || !/^[^\n]$/u.test(text)) return undefined;
	return Date.now() - lastLetter.time < TYPING_PAUSE ? lastLetter.typed : undefined;
}

/** Types what an earlier change typed, as a change of its own. */
function typeAgain(text: string): void {
	lastLetter = undefined;
	typeOverSelection(text);
}

function typeText(document: OpenDocument, selected: TextSelection, text: string): void {
	if (text === "\t" && selected.in !== null && "table" in selected.in) {
		goToNextCell(document, selected.in);
		return;
	}
	const change =
		keyChange(document, selected, text) ??
		replaceRange(document, rangeOf(selected), text, typingFormat());
	const before = typedBefore(selected, text);
	const typed = `${before ?? ""}${text}`;
	applyEdit({
		...change,
		name: t("change.typing"),
		joins: before !== undefined,
		repeat: () => typeAgain(typed),
	});
	const after = selection();
	const isLetter = after.kind === "text" && /^[^\n]$/u.test(text);
	lastLetter = isLetter ? { at: after, time: Date.now(), typed } : undefined;
}

/** The object with a name and the one it is in, if any. */
function objectNamed(document: OpenDocument, name: string) {
	const find = (drawing: Drawing): Drawing | undefined => {
		if (drawing.name === name) return drawing;
		return drawing.children.map(find).find((each) => each !== undefined);
	};
	for (const anchored of document.drawings) {
		const drawing = find(anchored.drawing);
		if (drawing !== undefined) return { anchored, drawing };
	}
	return undefined;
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

/** Types text at the cursor, in place of the selected text, or into the object selected. */
function typeOverSelection(text: string): void {
	const document = currentDocument();
	const selected = selection();
	if (selected.kind === "text") {
		typeText(document, selected, text);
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
	disabled: () => mode() === "Viewing",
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

function deletion(
	document: OpenDocument,
	selected: TextSelection,
	target: Target,
): Change | undefined {
	if (!isEmpty(selected)) return replaceRange(document, rangeOf(selected), "");
	const paragraph = paragraphOf(document, selected);
	const isAtStart = selected.head.offset === 0 && target.endsWith("before");
	const loosened = isAtStart ? loosenParagraph(document, paragraph) : undefined;
	if (loosened !== undefined) return loosened;
	const range = RANGES[target](paragraph, { in: selected.in, ...selected.head });
	return range && replaceRange(document, range, "");
}

/** Deletes the objects named, one after another, as one change. */
function deleteObjects(names: readonly string[], repeat: () => void): void {
	let change: Change | undefined;
	names.forEach((name, index) => {
		const found = objectNamed(currentDocument(), name);
		if (found === undefined) return;
		change = deleteObject(currentDocument(), found.anchored, found.drawing.element);
		applyEdit({ ...change, name: t("change.delete"), joins: index > 0, repeat });
	});
}

/** Deletes what is selected, or `target` at a cursor. */
function deleteSelection(target: Target): void {
	const selected = selection();
	const repeat = () => deleteSelection(target);
	if (selected.kind === "objects") {
		deleteObjects(selected.names, repeat);
		return;
	}
	const change = deletion(currentDocument(), selected, target);
	if (change !== undefined) applyEdit({ ...change, name: t("change.delete"), repeat });
}

const remove: Command = {
	run: (args) =>
		deleteSelection(choice(args, "what", { choices: TARGETS, usual: "character-after" })),
	disabled: () => mode() === "Viewing",
};

export const commands: Commands = { "text.type": type, "text.delete": remove };

/** The text cut or copied last, which Paste of the text's menu types: a page may not read the clipboard itself. */
const [copied, setCopied] = createSignal("");

export { copied };

/** The selected text as it is copied, which Paste then types too. */
export function copySelection(): string {
	const selected = selection();
	const text = selected.kind === "text" ? rangeText(currentDocument(), rangeOf(selected)) : "";
	if (text !== "") setCopied(text);
	return text;
}

/** Whether text is selected, which Cut and Copy need. */
export function hasSelectedText(): boolean {
	const selected = selection();
	return selected.kind === "text" && !isEmpty(selected);
}
