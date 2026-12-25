import type { PlacedPiece } from "./laid-pieces.ts";
import { type Matrix, moved, turned } from "./matrix.ts";
import { rectanglePath, type SheetCanvas } from "./sheet-canvas.ts";
import type { DrawnText } from "./text.ts";
import { type LaidLine, layOutText, pictureTop } from "./text-layout.ts";

/** The box that a text is in, in points. */
export interface TextBox {
	readonly width: number;
	readonly height: number;
	/** Whether it is drawn upside down, as in an object flipped top to bottom. */
	readonly isUpsideDown: boolean;
	/** What its paragraphs are to assistive technologies, such as P. */
	readonly role: string;
}

/** The directions of text whose lines run down the box, or up it. */
const TURNED: ReadonlySet<string> = new Set(["vert", "eaVert", "vert270"]);

/** The share of the box's free height that lies above the text. */
const FREE_ABOVE: Readonly<Record<string, number>> = { ctr: 0.5, b: 1 };

function drawRule(
	canvas: SheetCanvas,
	{ x, width, face, format }: PlacedPiece,
	middle: number,
): void {
	const { underlineThickness, unitsPerEm } = face.font;
	const height = (Math.max(underlineThickness, unitsPerEm / 20) / unitsPerEm) * format.size;
	const area = { left: x, top: middle - height / 2, width, height, isPage: false };
	const path = rectanglePath(area.left, area.top, width, height);
	canvas.fill(path, { colour: format.colour, gradient: null }, area);
}

async function drawPiece(canvas: SheetCanvas, piece: PlacedPiece, baseline: number): Promise<void> {
	await canvas.text(piece, piece.x, baseline);
	const { format, face } = piece;
	const ems = (units: number) => (units / face.font.unitsPerEm) * format.size;
	if (format.isUnderlined) drawRule(canvas, piece, baseline - ems(face.font.underlinePosition));
	if (format.isStruck) drawRule(canvas, piece, baseline - ems(face.font.xHeight) / 2);
}

async function drawBulletPicture(canvas: SheetCanvas, line: LaidLine): Promise<void> {
	const { picture } = line;
	const size = picture === null ? undefined : await canvas.imageSize(picture.path);
	if (picture === null || size === undefined) return;
	const scale = picture.side / Math.max(size.width, size.height);
	const [width, height] = [size.width * scale, size.height * scale];
	const top = pictureTop(line, picture) + (picture.side - height) / 2;
	await canvas.image(picture.path, { left: picture.x, top, width, height });
}

/** Draws lines of a text, each paragraph's as one element of `role`. */
export async function drawLines(
	canvas: SheetCanvas,
	lines: readonly LaidLine[],
	role: string,
): Promise<void> {
	const paragraphs = Map.groupBy(lines, ({ paragraph }) => paragraph);
	for (const own of paragraphs.values()) {
		if (own.every(({ pieces, picture }) => pieces.length === 0 && picture === null)) continue;
		await canvas.content({ role }, async () => {
			for (const line of own) {
				await drawBulletPicture(canvas, line);
				for (const piece of line.pieces) await drawPiece(canvas, piece, line.baseline);
			}
		});
	}
}

/** Takes the text's lines, which run right from the top left, to where they run in the box. */
function turnOf({ direction }: DrawnText, { width, height, isUpsideDown }: TextBox): Matrix[] {
	const isReversed = (direction === "vert270") !== isUpsideDown;
	return [
		...(isReversed ? [turned(180, width / 2, height / 2)] : []),
		...(TURNED.has(direction) ? [moved(width, 0), turned(90)] : []),
	];
}

/** The margins at the start and end of the lines, and before the first and after the last. */
function marginsOf({ margins, direction }: DrawnText) {
	const { left, right, top, bottom } = margins;
	return TURNED.has(direction)
		? { start: top, end: bottom, above: right, below: left }
		: { start: left, end: right, above: top, below: bottom };
}

/** Draws the text of an object, or of a table's cell, in its box. */
export async function drawText(canvas: SheetCanvas, text: DrawnText, box: TextBox): Promise<void> {
	const { start, end, above, below } = marginsOf(text);
	const isTurned = TURNED.has(text.direction);
	const [length, depth] = isTurned ? [box.height, box.width] : [box.width, box.height];
	const { lines, height } = await layOutText(text, length - start - end);
	const free = depth - above - below - height;
	await canvas.apart(async () => {
		for (const matrix of turnOf(text, box)) canvas.transform(matrix);
		canvas.transform(moved(start, above + free * (FREE_ABOVE[text.anchor] ?? 0)));
		await drawLines(canvas, lines, box.role);
	});
}

/** The height that a table's cell takes for its text, its margins around it. Text that runs down fits any. */
export async function heightForText(text: DrawnText, width: number): Promise<number> {
	if (TURNED.has(text.direction)) return 0;
	const { start, end, above, below } = marginsOf(text);
	const { height } = await layOutText(text, width - start - end);
	return height + above + below;
}
