import { choice, optionalFlag } from "../../model/arguments.ts";
import { withOwnTransform } from "../../model/change-transforms.ts";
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
import { isInOutline } from "../../model/outline-cursor.ts";
import { type OfficePackage, readPart, withPart } from "../../model/package.ts";
import { type DrawnSlide, readPresentation } from "../../model/presentation.ts";
import { onSlide } from "../../model/slide-command.ts";
import type { DrawnCell, DrawnTable } from "../../model/table.ts";
import { cellObject, shownCells } from "../../model/table-cells.ts";
import { withRowHeights } from "../../model/table-element.ts";
import { type DrawnText, plainText } from "../../model/text.ts";
import { ownTextBody, withTextFit } from "../../model/text-body.ts";
import { columnCount, columnDepth } from "../../model/text-columns.ts";
import { isStacked } from "../../model/text-direction.ts";
import { layOutInBox, lineLength } from "../../model/text-in-box.ts";
import { layOutText } from "../../model/text-layout.ts";
import { type TextLine, textLines } from "../../model/text-lines.ts";
import { MARGIN_SIDES } from "../../model/text-margins.ts";
import { typeText } from "../../model/type-text.ts";
import { element, findChild, replaceElement, type XmlElement } from "../../model/xml.ts";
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

/** The room that each line of an object's text has, which has no end for lines that run on. */
function lineRoom(object: DrawnObject, text: DrawnText): number {
	return text.wraps ? lineLength(text, object) : Number.POSITIVE_INFINITY;
}

/** How the letters of a text are laid out. */
function lettersOf({ scale, direction }: DrawnText) {
	return { scale, isStacked: isStacked(direction) };
}

/** The lines an object's text is drawn in. */
async function linesOf({ object, text }: Editing): Promise<TextLine[]> {
	const measured = text.paragraphs.map((paragraph) => measureParagraph(paragraph, lettersOf(text)));
	return textLines(await Promise.all(measured), lineRoom(object, text));
}

/** The least height of an object's text that is in columns. */
async function depthInColumns(object: DrawnObject, text: DrawnText): Promise<number> {
	const { lines } = await layOutText(text, lineLength(text, object));
	return columnDepth(lines, columnCount(text));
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
			lines: textLines(
				[await measureParagraph(paragraph, lettersOf(text))],
				lineRoom(object, text),
			),
			sizes: paragraph.runs.flatMap((run) => Array(run.text.length).fill(run.size * scale)),
			endSize: paragraph.end.size * scale,
		})),
	);
	const { width, height: whole } = fittedSize(paragraphs);
	const height = columnCount(text) === 1 ? whole : await depthInColumns(object, text);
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

/** The objects and cells of a slide that hold text, by the elements of their texts. */
type TextFrames = ReadonlyMap<XmlElement | undefined, DrawnObject>;

/** What holds each text of a slide. */
function textFrames(slide: DrawnSlide | undefined): TextFrames {
	const holders = everyObject(slide?.objects ?? []).flatMap(textHolders);
	return new Map(holders.map((holder) => [ownTextBody(holder.source), holder]));
}

/** Whether two texts lie the same way within their margins, which a cell tells apart from its text. */
function liesAlike(one: DrawnText | null, other: DrawnText | null): boolean {
	const isSameWay = one?.direction === other?.direction;
	return isSameWay && MARGIN_SIDES.every((side) => one?.margins[side] === other?.margins[side]);
}

/** Whether an object, or a table's cell, has the text and the room for it that it had `before`. */
function isAsBefore({ source, width, height, text }: DrawnObject, before: TextFrames): boolean {
	const holder = before.get(ownTextBody(source));
	if (holder?.width !== width || holder.height !== height) return false;
	return liesAlike(holder.text, text);
}

/** What the sum of some line heights may be off by, in points, as computers add them. */
const SUM_ERROR = 0.001;

/** The height of the text of a table's cell: that of its lines, or of a letter where they do not run across. */
async function cellTextHeight(object: DrawnObject, text: DrawnText): Promise<number> {
	if (text.direction !== "horz") {
		return Math.max(0, ...text.paragraphs.map(({ end }) => end.size * text.scale));
	}
	const { height } = await roomFor(object, text);
	return height - text.margins.top - text.margins.bottom;
}

/** The least height of a table's cell: its text in whole points, as the rows of a new table are high, and its margins. */
async function leastHeight(object: DrawnObject, { text }: DrawnCell): Promise<number> {
	const height = Math.ceil((await cellTextHeight(object, text)) - SUM_ERROR);
	return height + text.margins.top + text.margins.bottom;
}

/** The heights, by row, of the rows of a table that are lower than what their cells hold now takes. */
async function neededHeights(
	object: DrawnObject,
	table: DrawnTable,
	before: TextFrames,
): Promise<ReadonlyMap<number, number>> {
	const heights = new Map<number, number>();
	const cells = shownCells(table).filter(
		(cell) => cell.rowSpan === 1 && !isAsBefore(cellObject(object, cell), before),
	);
	for (const cell of cells) {
		const height = await leastHeight(cellObject(object, cell), cell);
		if (height > Math.max(cell.height + SUM_ERROR, heights.get(cell.row) ?? 0))
			heights.set(cell.row, height);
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

/** The steps in which text shrinks, as shares of its size, and how many of them it takes at most. */
const SHRINK_STEP = 0.025;
const MOST_STEPS = 30;

function scaleAfter(steps: number): number {
	return 1 - steps * SHRINK_STEP;
}

/** The largest share of its size at which a text fits its object, or the smallest there is where it fits at none. */
async function fittingScale(object: DrawnObject, text: DrawnText): Promise<number> {
	let [least, most] = [0, MOST_STEPS];
	while (least < most) {
		const steps = Math.floor((least + most) / 2);
		const { isInside } = await layOutInBox({ ...text, scale: scaleAfter(steps) }, object);
		if (isInside) most = steps;
		else least = steps + 1;
	}
	return scaleAfter(least);
}

/** Shrinks the text of an object until it fits, or lets it grow back to its own size. */
async function shrinkText(path: string, object: DrawnObject): Promise<void> {
	const { text } = object;
	if (text === null) return;
	const scale = await fittingScale(object, text);
	if (scale === text.scale) return;
	const fontScale = scale === 1 ? undefined : Math.round(scale * 100_000);
	fitTo(path, object, (shape) => withTextFit(shape, element("a:normAutofit", { fontScale })));
}

/** Makes an object as large as its text. */
async function fitObject(path: string, object: DrawnObject): Promise<void> {
	const { text } = object;
	if (text === null || text.direction !== "horz") return;
	const frame = await fittedFrame(object, text);
	fitTo(path, object, () => withFrame(withOwnTransform(object), frame));
}

/** Fits an object and its text to each other in the way that its own a:bodyPr tells. */
async function fitChanged(path: string, object: DrawnObject): Promise<void> {
	const properties = findChild(object.source, "p:txBody/a:bodyPr");
	if (findChild(properties, "a:spAutoFit") !== undefined) await fitObject(path, object);
	if (findChild(properties, "a:normAutofit") !== undefined) await shrinkText(path, object);
}

/** Fits those of some objects of a slide that follow the size of their text to it, the text that shrinks to its object, and the rows of tables, where the text or the object's size is not as `before`. */
async function fitObjects(
	path: string,
	objects: readonly DrawnObject[],
	before: TextFrames,
): Promise<void> {
	for (const object of objects) {
		if (object.table !== null) await fitRows(path, object, before);
		else if (!isAsBefore(object, before)) await fitChanged(path, object);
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

/** Puts the focus back in the text being edited, on the slide or in the Outline, after a menu had it. */
export function focusText(): void {
	const edited = isInOutline() ? ".outline [data-edited]" : ".object-text[contenteditable]";
	document.querySelector<HTMLElement>(edited)?.focus({ preventScroll: true });
}

export const commands: Commands = {
	"text.move": onSlide(moveCursor),
	"text.delete": onSlide(deleteText),
};
