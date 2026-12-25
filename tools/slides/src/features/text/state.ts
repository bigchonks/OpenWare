import { choice, optionalFlag } from "../../model/arguments.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import {
	changeSlides,
	currentSlide,
	documentPackage,
	slides,
	type TextRange,
	type TextSelection,
} from "../../model/document.ts";
import { withoutStep } from "../../model/history.ts";
import { measureParagraph } from "../../model/measured-text.ts";
import { type Frame, withFrame } from "../../model/object-frame.ts";
import {
	editedObject,
	editedText,
	everyObject,
	selectedTables,
	selectText,
	textHolders,
	textObjects,
} from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { type OfficePackage, readPart, withPart } from "../../model/package.ts";
import { type DrawnSlide, readPresentation } from "../../model/presentation.ts";
import { onSlide } from "../../model/slide-command.ts";
import type { DrawnTable } from "../../model/table.ts";
import { cellObject, shownCells } from "../../model/table-cells.ts";
import { withRowHeights } from "../../model/table-element.ts";
import { type DrawnText, plainText } from "../../model/text.ts";
import { ownTextBody } from "../../model/text-body.ts";
import { type TextLine, textLines } from "../../model/text-lines.ts";
import { typeText } from "../../model/type-text.ts";
import { findChild, replaceElement, type XmlElement } from "../../model/xml.ts";
import { cursorAfter } from "../../shared/cursor-after.ts";
import { deletedRange } from "../../shared/deleted-range.ts";
import { cursorInLines } from "./logic/cursor-in-lines.ts";
import { fittedSize } from "./logic/fitted-size.ts";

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

function editingNow(): Editing | undefined {
	const [object, selection] = [editedObject(), editedText()];
	if (object === undefined || object.text === null || selection === null) return undefined;
	return { object, text: object.text, selection };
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

/** The sizes of a slide's objects by the elements of their texts. */
type TextFrames = ReadonlyMap<XmlElement | undefined, Pick<Frame, "width" | "height">>;

/** The texts of a slide's objects and the sizes they are in. */
function textFrames(slide: DrawnSlide | undefined): TextFrames {
	const holders = everyObject(slide?.objects ?? []).flatMap(textHolders);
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

/** Changes the size of an object of the slide at `path` in the step made before. It may have changed again while its fonts loaded, and is then fitted for that change. */
function fitTo(
	path: string,
	{ source }: DrawnObject,
	change: (source: XmlElement) => XmlElement,
): void {
	const [pack, slide] = [documentPackage(), slides().find((each) => each.path === path)];
	const isThere = slide?.objects.some((object) => object.source === source) ?? false;
	if (pack === null || !isThere) return;
	const root = replaceElement(readPart(pack, path), source, change(source));
	withoutStep(() => changeSlides(withPart(pack, path, root)));
}

/** Makes the rows of a table as high as the text in them, where that no longer fits. */
async function fitRows(path: string, object: DrawnObject, before: TextFrames): Promise<void> {
	if (object.table === null) return;
	const heights = await neededHeights(object, object.table, before);
	if (heights.size > 0) fitTo(path, object, (frame) => withRowHeights(frame, heights));
}

/** Makes an object as large as its text. */
async function fitObject(path: string, object: DrawnObject): Promise<void> {
	const { text } = object;
	if (text === null || text.direction !== "horz") return;
	const frame = await fittedFrame(object, text);
	fitTo(path, object, (shape) => withFrame(shape, frame));
}

/** Fits those of some objects of a slide that follow the size of their text to it, and the rows of tables, where the text or the object's size is not as `before`. */
async function fitObjects(
	path: string,
	objects: readonly DrawnObject[],
	before: TextFrames,
): Promise<void> {
	for (const object of objects) {
		const follows = findChild(object.source, "p:txBody/a:bodyPr/a:spAutoFit") !== undefined;
		if (object.table !== null) await fitRows(path, object, before);
		else if (follows && !isAsBefore(object, before)) await fitObject(path, object);
	}
}

/** Fits the selected objects to the text that was changed in them since the presentation was `before`, or with `isEverywhere` those of every slide. Those in groups keep their size. */
export async function fitChangedText(before: OfficePackage, isEverywhere: boolean): Promise<void> {
	const [pack, selected] = [documentPackage(), new Set([...textObjects(), ...selectedTables()])];
	const changed = slides().filter(({ path }) => pack?.parts.get(path) !== before.parts.get(path));
	const shown = isEverywhere ? changed : changed.filter((slide) => slide === currentSlide());
	const slidesBefore = readPresentation(before).slides;
	for (const { path, objects } of shown) {
		const frames = textFrames(slidesBefore.find((slide) => slide.path === path));
		const fitted = isEverywhere ? objects : objects.filter((object) => selected.has(object));
		await fitObjects(path, fitted, frames);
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
