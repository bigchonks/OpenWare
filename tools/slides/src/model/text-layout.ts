import { type LaidCharacter, type PlacedPiece, piecesOf, placedPieces } from "./laid-pieces.ts";
import { offsetShare } from "./letter-sizes.ts";
import { type LetterLayout, measureCharacters } from "./measured-text.ts";
import {
	type DrawnParagraph,
	type DrawnRun,
	type DrawnText,
	type Spacing,
	type TextFormat,
	USUAL_LETTERS,
} from "./text.ts";
import { isStacked } from "./text-direction.ts";
import { faceOf, type TextFace } from "./text-faces.ts";
import { type TextLine, textLines } from "./text-lines.ts";

/** What of a paragraph laying it out takes. */
export type LayoutParagraph = Omit<DrawnParagraph, "level" | "defaults" | "levelLayout">;

/** What of a text laying it out takes. */
export interface LayoutText extends Pick<DrawnText, "wraps" | "isCentred" | "scale" | "direction"> {
	readonly paragraphs: readonly LayoutParagraph[];
}

/** The picture that is a paragraph's bullet, in a square on the line. */
interface BulletPicture {
	/** The path of its image. */
	readonly path: string;
	readonly x: number;
	readonly side: number;
}

/** A line of a text where it is drawn. Lengths are points from the text's top left. */
export interface LaidLine {
	/** The position of its paragraph in the text, from 0. */
	readonly paragraph: number;
	readonly top: number;
	readonly bottom: number;
	readonly baseline: number;
	readonly pieces: readonly PlacedPiece[];
	readonly picture: BulletPicture | null;
}

interface TextLayout {
	readonly lines: readonly LaidLine[];
	readonly height: number;
}

/** The bullet or number before a paragraph, with the room it takes on the first line. */
interface Label {
	readonly characters: readonly LaidCharacter[];
	/** The path of the image that it is, if any. */
	readonly picture: string | null;
	readonly size: number;
	readonly width: number;
}

/** A line before it has a place. Heights are above and below its baseline. */
interface LooseLine {
	readonly characters: readonly LaidCharacter[];
	readonly label: Label | null;
	/** Where it starts from the side that its paragraph starts at, and how long it is. */
	readonly inset: number;
	readonly width: number;
	/** Whether the paragraph goes on, so that a justified line fills its room. */
	readonly isWrapped: boolean;
	readonly above: number;
	readonly below: number;
}

/** A paragraph's lines before they have a place. */
interface LooseParagraph {
	readonly paragraph: LayoutParagraph;
	readonly lines: readonly LooseLine[];
}

/** The height of a line of single spacing, as a share of the text's size. */
const LINE = 1.2;

/** How far a picture bullet reaches below the baseline, as a share of its size. */
export const PICTURE_DROP = 0.125;

/** The share of a line's free width that lies before it. */
const FREE_BEFORE: Readonly<Record<string, number>> = { ctr: 0.5, r: 1 };

function heightOf({ unit, value }: Spacing, size: number): number {
	return unit === "points" ? value : value * LINE * size;
}

function sum(widths: readonly { readonly width: number }[]): number {
	return widths.reduce((total, { width }) => total + width, 0);
}

/** How the letters of a run are drawn that are as large as its capitals. */
function pieceFormat(run: TextFormat, scale: number): LaidCharacter["format"] {
	const lineSize = run.size * scale;
	const size = lineSize * offsetShare(run.offset);
	return {
		size,
		ruleSize: size,
		lineSize,
		raise: (run.offset / 100) * lineSize,
		spacing: run.spacing * scale,
		colour: run.colour,
		underline: run.underline,
		underlineColour: run.underlineColour,
		strike: run.strike,
		highlight: run.highlight,
		shadow: run.shadow,
	};
}

/** A run's characters with how they are drawn: in one format, and small capitals in another. */
async function runCharacters(run: DrawnRun, layout: LetterLayout): Promise<LaidCharacter[]> {
	const measured = await measureCharacters(run.text, run, layout);
	const large = pieceFormat(run, layout.scale);
	const least = measured.reduce((smallest, { size }) => Math.min(smallest, size), large.size);
	const small = { ...large, size: least };
	return measured.map((each) => ({ ...each, format: each.size < large.size ? small : large }));
}

/** The characters of a paragraph's runs, each with the formatting of its run. */
async function charactersOf(
	{ runs }: LayoutParagraph,
	layout: LetterLayout,
): Promise<LaidCharacter[]> {
	const laid = runs.map((run) => runCharacters(run, layout));
	return (await Promise.all(laid)).flat();
}

/** The bullet or number before a paragraph, which an empty one does not show. */
async function labelOf(paragraph: LayoutParagraph, layout: LetterLayout): Promise<Label | null> {
	const { bullet, label, runs, indent } = paragraph;
	const [first] = runs;
	if (first === undefined || (label === "" && bullet.image === null)) return null;
	const { unit, value } = bullet.size;
	const plain: DrawnRun = {
		...USUAL_LETTERS,
		text: label,
		link: null,
		size: unit === "points" ? value : (value / 100) * first.size,
		font: bullet.font ?? first.font,
		bold: false,
		italic: false,
		underline: "none",
		underlineColour: null,
		strike: "noStrike",
		colour: bullet.colour ?? first.colour,
		highlight: null,
		shadow: null,
	};
	const size = plain.size * layout.scale;
	const characters = bullet.image === null ? await runCharacters(plain, layout) : [];
	const least = bullet.image === null ? 0 : size;
	const width = Math.max(-indent, least, sum(characters));
	return { characters, picture: bullet.image, size, width };
}

/** How far a font reaches above and below the baseline in a line of its own. */
function reachOf({ font }: TextFace, size: number, spacing: Spacing) {
	const ascent = (font.ascent / font.unitsPerEm) * size;
	const descent = (-font.descent / font.unitsPerEm) * size;
	const above = ascent + (heightOf(spacing, size) - ascent - descent) / 2;
	return { above, below: heightOf(spacing, size) - above };
}

/** How far a line reaches above and below its baseline: as far as the largest of its characters, or of text of its paragraph's own size. */
function lineReach(
	characters: readonly LaidCharacter[],
	{ usual, size, spacing }: { usual: TextFace; size: number; spacing: Spacing },
): { above: number; below: number } {
	let { above, below } = reachOf(usual, size, spacing);
	for (const { face, format } of characters) {
		const reach = reachOf(face, format.lineSize, spacing);
		above = Math.max(above, reach.above);
		below = Math.max(below, reach.below);
	}
	return { above, below };
}

/** What hangs out of a line's end: spaces and tabs. */
const HANGING: ReadonlySet<string> = new Set([" ", "\t"]);

/** A line's characters without the spaces that hang out of its end. */
function withoutEnd(characters: readonly LaidCharacter[]): readonly LaidCharacter[] {
	return characters.slice(0, characters.findLastIndex(({ text }) => !HANGING.has(text)) + 1);
}

/** A paragraph's characters with each tab as wide as its line makes it. */
function withTabWidths(
	characters: readonly LaidCharacter[],
	lines: readonly TextLine[],
): readonly LaidCharacter[] {
	if (!characters.some(({ text }) => text === "\t")) return characters;
	const laid = [...characters];
	for (const { start, places } of lines) {
		for (const [at, left] of places.entries()) {
			const [character, right] = [laid[start + at], places[at + 1]];
			if (character?.text !== "\t" || right === undefined) continue;
			laid[start + at] = { ...character, width: right - left };
		}
	}
	return laid;
}

/** What a paragraph's lines are made of. */
interface ParagraphParts {
	readonly paragraph: LayoutParagraph;
	readonly characters: readonly LaidCharacter[];
	readonly label: Label | null;
	/** The font that an empty line of it is as high as. */
	readonly usual: TextFace;
	readonly scale: number;
}

/** The line of a paragraph from one character up to another, or to its end. */
function looseLine(parts: ParagraphParts, start: number, next: number | undefined): LooseLine {
	const { paragraph, usual, scale } = parts;
	const { marginLeft, indent, lineSpacing: spacing, end } = paragraph;
	const all = parts.characters.slice(start, next);
	const isBroken = all.at(-1)?.text === "\v";
	const isWrapped = next !== undefined && !isBroken;
	const characters = isWrapped ? withoutEnd(all) : all.slice(0, isBroken ? -1 : undefined);
	const isFirst = start === 0;
	const label = isFirst ? parts.label : null;
	return {
		characters,
		label,
		inset: marginLeft + (isFirst ? indent : 0),
		width: sum(characters) + (label?.width ?? 0),
		isWrapped,
		...lineReach([...(label?.characters ?? []), ...characters], {
			usual,
			size: end.size * scale,
			spacing,
		}),
	};
}

/** Breaks a paragraph into lines, `room` points wide. */
async function looseParagraph(
	paragraph: LayoutParagraph,
	layout: LetterLayout,
	room: number,
): Promise<LooseParagraph> {
	const measuredCharacters = await charactersOf(paragraph, layout);
	const label = await labelOf(paragraph, layout);
	const usual = await faceOf(paragraph.end);
	const measured = {
		text: paragraph.runs.map(({ text }) => text).join(""),
		widths: measuredCharacters.map(({ width }) => width),
		align: "l",
		marginLeft: paragraph.marginLeft,
		indent: paragraph.indent + (label?.width ?? 0),
		tabs: paragraph.tabs,
	};
	const broken = textLines([measured], room);
	const starts = broken.map(({ start }) => start);
	const characters = withTabWidths(measuredCharacters, broken);
	const parts = { paragraph, characters, label, usual, scale: layout.scale };
	const lines = starts.map((start, index) => looseLine(parts, start, starts[index + 1]));
	return { paragraph, lines };
}

/** What each space of a line is widened by to fill the free width. */
function stretchOf({ characters, isWrapped }: LooseLine, align: string, free: number): number {
	const fills = align === "dist" || (align === "just" && isWrapped);
	const spaces = characters.filter(({ text }) => text === " ").length;
	return fills && spaces > 0 ? free / spaces : 0;
}

/** A line's pieces and bullet in `room` points of width that start at `left`. */
function placeLine(
	line: LooseLine,
	{ align, isRightToLeft }: LayoutParagraph,
	{ left, room }: { left: number; room: number },
): Pick<LaidLine, "pieces" | "picture"> {
	const { label, inset, width, characters } = line;
	const free = Math.max(0, room - inset - width);
	const stretch = stretchOf(line, align, free);
	const before = stretch > 0 ? 0 : free * (FREE_BEFORE[align] ?? 0);
	const shift = stretch > 0 ? free : 0;
	const start = left + before + (isRightToLeft ? width + shift : inset);
	const forward = isRightToLeft ? -1 : 1;
	const labelWidth = label?.width ?? 0;
	const mark = { pieces: piecesOf(label?.characters ?? [], false), start, stretch: 0 };
	const text = {
		pieces: piecesOf(characters, stretch > 0),
		start: start + forward * labelWidth,
		stretch,
	};
	const pictureX = isRightToLeft ? start - labelWidth : start;
	const picture = label?.picture ?? null;
	return {
		pieces: [mark, text].flatMap((row) => placedPieces({ ...row, isRightToLeft })),
		picture: picture === null ? null : { path: picture, x: pictureX, side: label?.size ?? 0 },
	};
}

/** The width that a text's paragraphs share, and where it starts: centred text takes no more than its longest line. */
function columnOf(
	{ wraps, isCentred }: LayoutText,
	paragraphs: readonly LooseParagraph[],
	room: number,
): { left: number; room: number } {
	if (!isCentred) return { left: 0, room };
	const widths = paragraphs.flatMap(({ lines }) => lines.map((line) => line.inset + line.width));
	const widest = widths.reduce((most, width) => Math.max(most, width), 0);
	const width = wraps ? Math.min(widest, room) : widest;
	return { left: (room - width) / 2, room: width };
}

/** Lays a text out in lines, `room` points wide, as the slide editor shows it. */
export async function layOutText(text: LayoutText, room: number): Promise<TextLayout> {
	const { paragraphs, wraps, scale } = text;
	const width = wraps ? room : Number.POSITIVE_INFINITY;
	const layout = { scale, isStacked: isStacked(text.direction) };
	const loose = await Promise.all(paragraphs.map((each) => looseParagraph(each, layout, width)));
	const column = columnOf(text, loose, room);
	const lines: LaidLine[] = [];
	let top = 0;
	for (const [index, { paragraph, lines: own }] of loose.entries()) {
		const size = paragraph.end.size * scale;
		if (index > 0) top += heightOf(paragraph.spaceBefore, size);
		for (const line of own) {
			const bottom = top + line.above + line.below;
			const placed = placeLine(line, paragraph, column);
			lines.push({ paragraph: index, top, bottom, baseline: top + line.above, ...placed });
			top = bottom;
		}
		top += heightOf(paragraph.spaceAfter, size);
	}
	return { lines, height: top };
}

/** How far above a line's baseline the top of its picture bullet lies. */
export function pictureTop({ baseline }: LaidLine, { side }: BulletPicture): number {
	return baseline - side * (1 - PICTURE_DROP);
}
