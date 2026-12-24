import type { PressPlace } from "@openware/tool-sdk/headless";
import { nextCharacter, nextWord, previousCharacter, previousWord } from "./boundaries.ts";
import { headerPage } from "./document.ts";
import { headerPlace, isSameHeader } from "./header-place.ts";
import { readInline } from "./inline.ts";
import type { Layout, PlacedLine } from "./layout.ts";
import { offsetToX, xToOffset } from "./lines.ts";
import {
	isCell,
	isInBody,
	lengthOf,
	paragraphAt,
	sameWhere,
	storyAt,
	type Where,
} from "./places.ts";
import { type ParagraphBlock, paragraphsWithin, type Story } from "./stories.ts";

/** Where a movement key takes the cursor, as text.move names it. */
export const MOVES = [
	"character-left",
	"character-right",
	"word-left",
	"word-right",
	"line-up",
	"line-down",
	"line-start",
	"line-end",
	"paragraph-up",
	"paragraph-down",
	"page-up",
	"page-down",
	"window-top",
	"window-bottom",
	"document-start",
	"document-end",
] as const;

export type Move = (typeof MOVES)[number];

/** Where a move starts. */
export interface Journey {
	readonly layout: Layout;
	readonly from: PressPlace;
	/** Whether the selection is extended, which keeps the cursor in its text. */
	readonly extend: boolean;
	/** How far from the page's left edge moves up and down keep the cursor. */
	readonly goal: number;
}

type Direction = 1 | -1;

/** The text that holds the tables a cell is in, outside all of them. */
function outermost({ layout }: Journey, story: Story): Story {
	let around = story;
	while (isCell(around.where)) around = storyAt(layout.document, around.where.in ?? null);
	return around;
}

/** The paragraphs a cursor goes through: its text's, or for one that may leave a cell those of the tables too. */
function pathOf(journey: Journey, paragraph: ParagraphBlock): readonly ParagraphBlock[] {
	const { story } = paragraph;
	return journey.extend ? story.paragraphs : paragraphsWithin(outermost(journey, story));
}

function placeIn({ story, number }: ParagraphBlock, offset: number): PressPlace {
	return { in: story.where, paragraph: number, offset };
}

/** The start of the next paragraph, or the end of the one before; the place itself at the text's edge. */
function crossParagraph(journey: Journey, direction: Direction): PressPlace {
	const paragraph = paragraphAt(journey.layout.document, journey.from);
	const path = pathOf(journey, paragraph);
	const next = path[path.findIndex((each) => each.element === paragraph.element) + direction];
	if (next === undefined) return journey.from;
	return placeIn(next, direction > 0 ? 0 : lengthOf(next));
}

function stepThrough(
	journey: Journey,
	direction: Direction,
	step: (text: string, offset: number) => number,
): PressPlace {
	const { from, layout } = journey;
	const { text } = readInline(paragraphAt(layout.document, from).element);
	const isAtEdge = from.offset === (direction > 0 ? text.length : 0);
	if (isAtEdge) return crossParagraph(journey, direction);
	return { ...from, offset: step(text, from.offset) };
}

/** The lines of a paragraph: in the header or footer that is edited those on the page it is edited on, and else those on the first page that shows each. */
export function linesOf(layout: Layout, block: ParagraphBlock): readonly PlacedLine[] {
	const place = headerPlace(block.story.where);
	const page = layout.pages[headerPage() ?? -1];
	if (place !== undefined && page !== undefined && isSameHeader(page[place.side].place, place)) {
		return page[place.side].lines.filter(({ box }) => box.block === block);
	}
	return layout.lines.get(block) ?? [];
}

/** The line a place is on: at the start of a wrapped line that one, not the one before. */
export function lineAt(layout: Layout, place: PressPlace): PlacedLine | undefined {
	const lines = linesOf(layout, paragraphAt(layout.document, place));
	return lines.findLast(({ box }) => box.line.start <= place.offset) ?? lines[0];
}

/** The last place on a line: before the space or break that ends it, but at a paragraph's end. */
export function lineEnd({ box }: PlacedLine): number {
	const { line, block } = box;
	const { text } = readInline(block.element);
	if (line.ended === "paragraph" || line.end === line.start) return line.end;
	return previousCharacter(text, line.end);
}

function placeOnLine(placed: PlacedLine, x: number): PressPlace {
	const { line, block } = placed.box;
	const offset = Math.min(xToOffset(line, x - placed.left), lineEnd(placed));
	return placeIn(block, Math.max(line.start, offset));
}

/** The distance of a place from its page's left edge. */
export function placeToX(layout: Layout, place: PressPlace): number {
	const placed = lineAt(layout, place);
	return placed === undefined ? 0 : placed.left + offsetToX(placed.box.line, place.offset);
}

/** The lines of the texts that a cursor in a line moves through, from the top of the first page down. */
function linesAround(journey: Journey, line: PlacedLine): PlacedLine[] {
	const paragraph = line.box.block;
	return pathOf(journey, paragraph).flatMap((each) => linesOf(journey.layout, each));
}

function sideDistance({ box, left }: PlacedLine, x: number): number {
	const { line } = box;
	return Math.max(0, left + line.left - x, x - (left + line.left + line.width));
}

/** Whether a line stands wholly past another one in a direction, on its page or on one further on. */
function isPast(line: PlacedLine, from: PlacedLine, direction: Direction): boolean {
	if (line.page !== from.page) return (line.page - from.page) * direction > 0;
	const middle = line.top + line.box.height / 2;
	return direction > 0 ? middle > from.top + from.box.height : middle < from.top;
}

/** How far past `from` a line is, pages first. */
function depthPast(line: PlacedLine, from: PlacedLine, direction: Direction): number {
	return ((line.page - from.page) * 100_000 + line.top - from.top) * direction;
}

/** Whether two texts are cells side by side in one row. */
function areBeside(one: Where, other: Where): boolean {
	if (!isCell(one) || !isCell(other) || one.column === other.column) return false;
	return sameWhere({ ...one, column: 0 }, { ...other, column: 0 });
}

function moveLine(journey: Journey, direction: Direction): PressPlace {
	const { layout, from, goal } = journey;
	const line = lineAt(layout, from);
	if (line === undefined) return from;
	const beside = linesOf(layout, line.box.block);
	const inParagraph = beside[beside.indexOf(line) + direction];
	if (inParagraph !== undefined) return placeOnLine(inParagraph, goal);
	const past = linesAround(journey, line)
		.filter((each) => isPast(each, line, direction))
		.filter((each) => !areBeside(line.box.block.story.where, each.box.block.story.where));
	const nearest = past.reduce(
		(least, each) => Math.min(least, depthPast(each, line, direction)),
		Number.POSITIVE_INFINITY,
	);
	const row = past.filter((each) => depthPast(each, line, direction) < nearest + 4);
	const closest = row.sort((a, b) => sideDistance(a, goal) - sideDistance(b, goal))[0];
	return closest === undefined ? from : placeOnLine(closest, goal);
}

/** The body's lines on a page, without those of its tables unless it has no others. None for a move in another text, which it does not leave. */
function linesOnPage({ layout, from }: Journey, page: number): readonly PlacedLine[] {
	if (!isInBody(from.in)) return [];
	const lines = layout.pages[page]?.body.lines ?? [];
	const own = lines.filter(({ box }) => box.block.story.where === null);
	return own.length > 0 ? own : lines;
}

function pageOf({ layout, from }: Journey): number {
	return lineAt(layout, from)?.page ?? 0;
}

/** The line of some that is nearest to a height, or undefined for none. */
function lineNear(lines: readonly PlacedLine[], top: number): PlacedLine | undefined {
	const distance = (each: PlacedLine) => Math.abs(each.top - top);
	const [first, ...others] = lines;
	return others.reduce((best, each) => {
		return best !== undefined && distance(best) <= distance(each) ? best : each;
	}, first);
}

/** Moves to the same height of the page before or after, or as far as the window is high where a view has all the text on one page. */
function movePage(journey: Journey, direction: Direction): PressPlace {
	const { frame } = journey.layout;
	const line = lineAt(journey.layout, journey.from);
	if (line === undefined) return moveToEdge(journey, direction);
	const [step, distance] = frame?.isEndless ? [0, frame.height * direction] : [direction, 0];
	const lines = linesOnPage(journey, pageOf(journey) + step);
	const nearest = lineNear(lines, line.top + distance);
	if (nearest === undefined || nearest === line) return moveToEdge(journey, direction);
	return placeOnLine(nearest, journey.goal);
}

/** Moves to the start of the page's first line or the end of its last one. */
function moveInWindow(journey: Journey, edge: "top" | "bottom"): PressPlace {
	const lines = linesOnPage(journey, pageOf(journey));
	const line = edge === "top" ? lines[0] : lines.at(-1);
	if (line === undefined) return journey.from;
	const { block } = line.box;
	return placeIn(block, edge === "top" ? line.box.line.start : lineEnd(line));
}

function moveToEdge(journey: Journey, direction: Direction): PressPlace {
	const { story } = paragraphAt(journey.layout.document, journey.from);
	const { paragraphs } = journey.extend ? story : outermost(journey, story);
	const edge = direction > 0 ? paragraphs.at(-1) : paragraphs[0];
	if (edge === undefined) return journey.from;
	return placeIn(edge, direction > 0 ? lengthOf(edge) : 0);
}

function moveToLineEdge({ layout, from }: Journey, direction: Direction): PressPlace {
	const line = lineAt(layout, from);
	if (line === undefined) return from;
	return { ...from, offset: direction > 0 ? lineEnd(line) : line.box.line.start };
}

/** Moves to the start of the paragraph, or from there to the start of the one before. */
function moveParagraphUp(journey: Journey): PressPlace {
	const start = journey.from.offset > 0 ? journey.from : crossParagraph(journey, -1);
	return { ...start, offset: 0 };
}

function moveParagraphDown(journey: Journey): PressPlace {
	const next = crossParagraph(journey, 1);
	if (next !== journey.from) return next;
	return moveToEdge({ ...journey, extend: true }, 1);
}

const MOVERS: Readonly<Record<Move, (journey: Journey) => PressPlace>> = {
	"character-left": (journey) => stepThrough(journey, -1, previousCharacter),
	"character-right": (journey) => stepThrough(journey, 1, nextCharacter),
	"word-left": (journey) => stepThrough(journey, -1, previousWord),
	"word-right": (journey) => stepThrough(journey, 1, nextWord),
	"line-up": (journey) => moveLine(journey, -1),
	"line-down": (journey) => moveLine(journey, 1),
	"line-start": (journey) => moveToLineEdge(journey, -1),
	"line-end": (journey) => moveToLineEdge(journey, 1),
	"paragraph-up": moveParagraphUp,
	"paragraph-down": moveParagraphDown,
	"page-up": (journey) => movePage(journey, -1),
	"page-down": (journey) => movePage(journey, 1),
	"window-top": (journey) => moveInWindow(journey, "top"),
	"window-bottom": (journey) => moveInWindow(journey, "bottom"),
	"document-start": (journey) => moveToEdge(journey, -1),
	"document-end": (journey) => moveToEdge(journey, 1),
};

/** Whether a move goes up or down and so keeps the cursor's distance from the left. */
export function keepsGoal(move: Move): boolean {
	return ["line-up", "line-down", "page-up", "page-down"].includes(move);
}

/** Where a movement key takes the cursor. */
export function moveFrom(move: Move, journey: Journey): PressPlace {
	return MOVERS[move](journey);
}
