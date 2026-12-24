import { loadFont } from "@openware/typesetting";
import fontkit, { type Font } from "@pdf-lib/fontkit";
import { choice, optionalFlag } from "../../model/arguments.ts";
import { listKind } from "../../model/bullet.ts";
import { changeObjects } from "../../model/change-objects.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { currentSlide, type TextRange, type TextSelection } from "../../model/document.ts";
import { withoutStep } from "../../model/history.ts";
import { type Frame, withFrame } from "../../model/object-frame.ts";
import {
	editedObject,
	editedText,
	everyObject,
	findObject,
	selectedTables,
	selectText,
	textHolders,
	textObjects,
} from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { onSlide } from "../../model/slide-command.ts";
import type { DrawnTable } from "../../model/table.ts";
import { cellObject, shownCells } from "../../model/table-cells.ts";
import { withRowHeights } from "../../model/table-element.ts";
import { type DrawnParagraph, type DrawnText, plainText } from "../../model/text.ts";
import { ownTextBody } from "../../model/text-body.ts";
import { typeText } from "../../model/type-text.ts";
import { findChild, type XmlElement } from "../../model/xml.ts";
import { cursorAfter } from "../../shared/cursor-after.ts";
import { deletedRange } from "../../shared/deleted-range.ts";
import { fontFamily } from "../../shared/font-family.ts";
import { characterWidths } from "./logic/character-widths.ts";
import { cursorInLines } from "./logic/cursor-in-lines.ts";
import { fittedSize } from "./logic/fitted-size.ts";
import { type MeasuredParagraph, type TextLine, textLines } from "./logic/text-lines.ts";

const DIRECTIONS = ["forward", "back"] as const;
const DELETE_UNITS = ["character", "word"] as const;
const MOVE_UNITS = ["character", "word", "line", "paragraph", "line-end", "text"] as const;

interface Move {
	readonly unit: (typeof MOVE_UNITS)[number];
	readonly direction: (typeof DIRECTIONS)[number];
	readonly isSelecting: boolean;
}

/** An object whose text is being edited, with that text and what is selected of it. */
interface Editing {
	readonly object: DrawnObject;
	readonly text: DrawnText;
	readonly selection: TextSelection;
}

type Run = DrawnParagraph["runs"][number];

/** The fonts that text was measured in, by family and style. */
const fonts = new Map<string, Promise<Font>>();

function editingNow(): Editing | undefined {
	const [object, selection] = [editedObject(), editedText()];
	if (object === undefined || object.text === null || selection === null) return undefined;
	return { object, text: object.text, selection };
}

/** The font a run is drawn in, loaded once. */
function fontOf({ font, bold, italic }: Run): Promise<Font> {
	const family = fontFamily(font);
	const key = `${family} ${bold} ${italic}`;
	const known = fonts.get(key);
	if (known !== undefined) return known;
	const loading = loadFont(family, { bold, italic }).then((bytes) => fontkit.create(bytes));
	fonts.set(key, loading);
	loading.catch(() => fonts.delete(key));
	return loading;
}

async function measureParagraph(
	paragraph: DrawnParagraph,
	scale: number,
): Promise<MeasuredParagraph> {
	const { runs, align, isRightToLeft, marginLeft, indent, bullet } = paragraph;
	const widths = await Promise.all(
		runs.map(async (run) => characterWidths(run.text, await fontOf(run), run.size * scale)),
	);
	return {
		text: runs.map((run) => run.text).join(""),
		widths: widths.flat(),
		align,
		isRightToLeft,
		marginLeft,
		// A bullet or number fills the space that a hanging indent leaves before the text.
		indent: listKind(bullet) === "none" ? indent : Math.max(0, indent),
	};
}

/** The length of a line of an object's text, which runs down the object when it is turned. */
function lineRoom({ width, height }: DrawnObject, { wraps, direction, margins }: DrawnText) {
	if (!wraps) return Number.POSITIVE_INFINITY;
	const isTurned = ["vert", "eaVert", "vert270"].includes(direction);
	return isTurned ? height - margins.top - margins.bottom : width - margins.left - margins.right;
}

/** The lines an object's text is drawn in. */
async function linesOf({ object, text }: Editing): Promise<TextLine[]> {
	const measured = text.paragraphs.map((paragraph) => measureParagraph(paragraph, text.scale));
	return textLines(await Promise.all(measured), lineRoom(object, text));
}

/** The room that a text takes in an object, its margins around it. */
async function roomFor(
	object: DrawnObject,
	text: DrawnText,
): Promise<Pick<Frame, "width" | "height">> {
	const { margins, scale } = text;
	const paragraphs = await Promise.all(
		text.paragraphs.map(async (paragraph) => ({
			...paragraph,
			lines: textLines([await measureParagraph(paragraph, scale)], lineRoom(object, text)),
			sizes: paragraph.runs.flatMap((run) => Array(run.text.length).fill(run.size * scale)),
			endSize: paragraph.end.size * scale,
		})),
	);
	const { width, height } = fittedSize(paragraphs);
	return {
		width: width + margins.left + margins.right,
		height: height + margins.top + margins.bottom,
	};
}

/** How much of the width that a text box gains goes to its left, by how its text is aligned. */
const GROWS_LEFT: Readonly<Record<string, number>> = { ctr: 0.5, r: 1 };

/** The frame of an object that is as high as its text, and as wide too unless its lines wrap. A side without a length, as a pasted text box has, grows from its middle. */
async function fittedFrame(object: DrawnObject, text: DrawnText): Promise<Frame> {
	const { left, width, height } = object;
	const room = await roomFor(object, text);
	const top = height === 0 ? object.top - room.height / 2 : object.top;
	if (text.wraps) return { left, top, width, height: room.height };
	const share = width === 0 ? 0.5 : (GROWS_LEFT[text.paragraphs[0]?.align ?? "l"] ?? 0);
	return { left: left - (room.width - width) * share, top, ...room };
}

/** The sizes of the current slide's objects by the elements of their texts. */
type TextFrames = ReadonlyMap<XmlElement | undefined, Pick<Frame, "width" | "height">>;

/** The texts of the current slide's objects and the sizes they are in, for `fitChangedText` to tell which a command changed. */
export function textFrames(): TextFrames {
	const holders = everyObject(currentSlide()?.objects ?? []).flatMap(textHolders);
	return new Map(holders.map((holder) => [ownTextBody(holder.source), holder]));
}

/** Whether an object, or a table's cell, has the text and the size that it had `before`. */
function isAsBefore({ source, width, height }: DrawnObject, before: TextFrames): boolean {
	const frame = before.get(ownTextBody(source));
	return frame?.width === width && frame.height === height;
}

/** The heights, by row, of the rows of a table that are lower than what their cells hold now takes. */
async function neededHeights(
	object: DrawnObject,
	table: DrawnTable,
	before: TextFrames,
): Promise<ReadonlyMap<number, number>> {
	const heights = new Map<number, number>();
	const cells = shownCells(table).filter((cell) => {
		const isLevel = cell.rowSpan === 1 && cell.text.direction === "horz";
		return isLevel && !isAsBefore(cellObject(object, cell), before);
	});
	for (const cell of cells) {
		const { height } = await roomFor(cellObject(object, cell), cell.text);
		if (height > Math.max(cell.height, heights.get(cell.row) ?? 0)) heights.set(cell.row, height);
	}
	return heights;
}

/** Makes the rows of a table as high as the text in them, where that no longer fits. */
async function fitRows(object: DrawnObject, before: TextFrames): Promise<void> {
	if (object.table === null) return;
	const heights = await neededHeights(object, object.table, before);
	if (heights.size === 0 || findObject(object.name)?.source !== object.source) return;
	withoutStep(() => changeObjects([{ object }], (frame) => withRowHeights(frame, heights)));
}

async function fitObject(object: DrawnObject): Promise<void> {
	const { text } = object;
	if (text === null || text.direction !== "horz") return;
	const frame = await fittedFrame(object, text);
	// The object may have changed again while its fonts loaded, and is then fitted for that change.
	if (findObject(object.name)?.source !== object.source) return;
	withoutStep(() => changeObjects([{ object }], (shape) => withFrame(shape, frame)));
}

/** Fits the selected objects that follow the size of their text to it, and the rows of the selected tables, where the text or the object's size is not as `before`. Those in groups keep their size. */
export async function fitChangedText(before: TextFrames): Promise<void> {
	const onSlide = new Set(currentSlide()?.objects ?? []);
	for (const object of textObjects().filter((each) => onSlide.has(each))) {
		const follows = findChild(object.source, "p:txBody/a:bodyPr/a:spAutoFit") !== undefined;
		if (follows && !isAsBefore(object, before)) await fitObject(object);
	}
	for (const object of selectedTables().filter((each) => onSlide.has(each))) {
		await fitRows(object, before);
	}
}

/** Puts the text cursor at `cursor`, or extends the selected text to there from where it started. */
function placeCursor({ object, selection }: Editing, cursor: number, isSelecting: boolean): void {
	const from = selection.isBackward ? selection.end : selection.start;
	const start = isSelecting ? from : cursor;
	selectText(object.name, {
		start: Math.min(start, cursor),
		end: Math.max(start, cursor),
		isBackward: cursor < start,
	});
}

function cursorOf({ start, end, isBackward }: TextSelection): number {
	return isBackward ? start : end;
}

/** Moves by lines, which takes the fonts they are drawn in. */
async function moveInLines(
	editing: Editing,
	{ unit, direction, isSelecting }: Move & { readonly unit: "line" | "line-end" },
): Promise<void> {
	const lines = await linesOf(editing);
	const now = editingNow();
	// The text may have changed while its fonts loaded.
	if (now?.object !== editing.object) return;
	const cursor = cursorOf(now.selection);
	placeCursor(now, cursorInLines(lines, { cursor, unit, direction }), isSelecting);
}

/** The side of the selected text that Left or Right without Shift goes to. */
function sideOf({ start, end }: TextRange, direction: Move["direction"]): number {
	return direction === "forward" ? end : start;
}

function moveCursor(args: Arguments): Promise<void> | undefined {
	const unit = choice(args, "unit", { choices: MOVE_UNITS, usual: "character" });
	const direction = choice(args, "direction", { choices: DIRECTIONS, usual: "forward" });
	const isSelecting = optionalFlag(args, "select") ?? false;
	const editing = editingNow();
	if (editing === undefined) return undefined;
	if (unit === "line" || unit === "line-end") {
		return moveInLines(editing, { unit, direction, isSelecting });
	}
	const { selection, text } = editing;
	const collapses = unit === "character" && !isSelecting && selection.start < selection.end;
	const move = { cursor: cursorOf(selection), unit, direction, isSelecting };
	const cursor = collapses ? sideOf(selection, direction) : cursorAfter(plainText(text), move);
	placeCursor(editing, cursor, isSelecting);
	return undefined;
}

function deleteText(args: Arguments): void {
	const unit = choice(args, "unit", { choices: DELETE_UNITS, usual: "character" });
	const direction = choice(args, "direction", { choices: DIRECTIONS, usual: "forward" });
	const editing = editingNow();
	if (editing === undefined) return;
	const { text, selection } = editing;
	typeText("", deletedRange(plainText(text), selection, { unit, direction }));
}

/** Puts the focus back in the text being edited, after a menu had it. */
export function focusText(): void {
	document
		.querySelector<HTMLElement>(".object-text[contenteditable]")
		?.focus({ preventScroll: true });
}

export const commands: Commands = {
	"text.move": onSlide(moveCursor),
	"text.delete": onSlide(deleteText),
};
