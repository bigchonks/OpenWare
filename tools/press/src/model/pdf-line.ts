import { themeFor } from "@openware/tool-sdk/theme";
import { authorColour } from "./author-colour.ts";
import { allSides, textBoxesIn } from "./boxed-text.ts";
import { barPlaceIn, type ChangeArea, changeAreasIn } from "./change-areas.ts";
import { commentsOn } from "./commented-text.ts";
import type { LineBox } from "./flow.ts";
import type { PlacedLine } from "./layout.ts";
import { areasInLine, inTextOrder, type Label, type Segment } from "./lines.ts";
import { linksIn, type TextLink } from "./links.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import { frameArea, type LineFrame } from "./paragraph-frame.ts";
import { drawBorders } from "./pdf-borders.ts";
import { movedBy } from "./pdf-canvas.ts";
import { isDrawn } from "./pdf-object.ts";
import type { Pen, Surface } from "./pdf-pen.ts";
import { textWidth } from "./pdf-text.ts";
import { remembered } from "./remembered.ts";
import { partsFromRight } from "./right-to-left-parts.ts";
import type { ParagraphBlock } from "./stories.ts";
import { textLines } from "./text-lines.ts";
import { backgroundOf } from "./text-look.ts";

/** The width of the lines that mark changes and comments. */
const MARK_WIDTH = 1.5;
const TINT_LINE = 0.75;

/** How much of a comment's colour the text it is on does not show, in per cent. */
const TINT_TRANSPARENCY = 82;

/** Where the line through deleted text stands, in sizes of the text. */
const DELETED = -0.28;

/** The dashes and gaps of what fills a tab, in points. */
const LEADERS: Readonly<Record<string, readonly number[]>> = {
	underscore: [],
	heavy: [],
	hyphen: [3, 2],
};
const DOTS = [0.75, 2.25];
/** How far above the baseline middle dots stand, in sizes of the text. */
const MIDDLE = 0.3;
/** The width of the bar that a tab stop draws. */
const BAR_WIDTH = 0.75;

const { tokens } = themeFor("light");

/** The colour that an author's changes and comments show in on paper. */
export function markColour(document: OpenDocument, author: string): string {
	return tokens[authorColour(document, author)] ?? "#000000";
}

const linksByParagraph = remembered((document: OpenDocument) =>
	Map.groupBy(linksIn(document), ({ paragraph }) => paragraph),
);
const objectsByParagraph = remembered((document: OpenDocument) =>
	Map.groupBy(document.drawings, ({ paragraph }) => paragraph),
);

/** The object that a segment leaves room for. */
function objectOf(
	{ document }: Pen["layout"],
	block: ParagraphBlock,
	{ object, start }: Segment,
): AnchoredDrawing | undefined {
	if (object?.drawing === undefined) return undefined;
	return objectsByParagraph(document)
		.get(block)
		?.find(({ offset }) => offset === start);
}

/** Segments next to each other that one link is on or none, or the place of an object. */
interface Stretch {
	readonly link: TextLink | undefined;
	readonly object: AnchoredDrawing | undefined;
	readonly segments: Segment[];
}

function stretchesOf({ layout }: Pen, { box: { block, line } }: PlacedLine): Stretch[] {
	const links = linksByParagraph(layout.document).get(block) ?? [];
	const stretches: Stretch[] = [];
	for (const segment of inTextOrder(line)) {
		const link = links.find(({ start, end }) => start <= segment.start && segment.start < end);
		const object = objectOf(layout, block, segment);
		const last = stretches.at(-1);
		const isBeside = segment.gap === 0 && object === undefined;
		const goesOn = last?.link === link && last?.object === undefined && isBeside;
		if (last !== undefined && goesOn) last.segments.push(segment);
		else stretches.push({ link, object, segments: [segment] });
	}
	return stretches;
}

/** The text that a segment draws: an object that is drawn leaves its room to the page's objects. */
function shownText({ kind, object, text }: Segment): string {
	if (kind === "text") return text;
	return kind === "object" && object?.drawing === undefined ? (object?.text ?? "") : "";
}

/** What of a pen draws text alone. */
type TextPen = Pick<Pen, "canvas" | "write">;

/** Draws the lines under and through a segment's text. */
function drawDecoration({ canvas }: TextPen, segment: Segment, baseline: number): void {
	for (const { path, width, dashes, colour } of textLines(segment, baseline)) {
		canvas.path(path, undefined, { paint: { hex: colour }, width, dashes });
	}
}

/** Draws what fills a tab. */
function drawLeader({ canvas }: TextPen, segment: Segment, baseline: number): void {
	const { look, size, left, width, leader } = segment;
	const top = leader === "middleDot" ? baseline - size * MIDDLE : baseline;
	const line = { width: leader === "heavy" ? 1.5 : 0.75, dashes: LEADERS[leader] ?? DOTS };
	const paint = { hex: look.colour.hex };
	canvas.line({ left, top }, { left: left + width, top }, { paint, ...line });
}

/** Draws the text of a segment, or what fills its tab, on a baseline. */
export function drawSegment(pen: TextPen, segment: Segment, baseline: number): void {
	const { look, face, size, shift, left, leader, isRightToLeft } = segment;
	const { features, scale } = look;
	const text = shownText(segment);
	if (text !== "") {
		const { hex: colour } = look.colour;
		const advances = segment.kind === "text" ? { advances: segment.advances } : {};
		const place = { left, baseline: baseline - shift };
		const given = { ...place, ...advances, ...(isRightToLeft && { isRightToLeft }) };
		pen.write({ text, face, size, colour, features, scale, ...given });
		drawDecoration(pen, segment, baseline - shift);
	}
	if (segment.kind === "tab" && leader !== "none") drawLeader(pen, segment, baseline);
}

/** Draws some segments of a line, and has them lead where their link does. */
function drawStretch(pen: Pen, stretch: Stretch, { block, line }: LineBox): void {
	const { structure } = pen;
	const { link, object, segments } = stretch;
	const tag = link === undefined ? structure.ofText(block) : structure.ofLink(link);
	// The place of an object in the order of the text is where the line comes to it.
	if (object !== undefined && isDrawn(pen, object.drawing)) structure.ofObject(object);
	pen.mark(tag, () => {
		for (const segment of segments) drawSegment(pen, segment, line.baseline);
	});
	if (link === undefined || segments.length === 0) return;
	const left = Math.min(...segments.map((segment) => segment.left));
	const right = Math.max(...segments.map((segment) => segment.left + segment.width));
	pen.link({ left, top: 0, width: right - left, height: line.height }, link, tag);
}

/** Draws the shading and borders of a line's paragraph. */
function drawFrame(canvas: Surface, frame: LineFrame, height: number): void {
	const area = frameArea(frame, height);
	const { hex } = frame.shading ?? { hex: null };
	if (hex !== null) canvas.fillArea(area, { hex });
	drawBorders(canvas, area, frame);
}

/** Tints the text of a line that comments are on in their authors' colours. */
function drawTints({ canvas, layout: { document } }: Pen, { block, line }: LineBox): void {
	const { height } = line;
	for (const part of commentsOn(document, block)) {
		const hex = markColour(document, part.thread.first.author);
		for (const area of areasInLine(line, part)) {
			canvas.fillArea({ ...area, top: 0, height }, { hex, transparency: TINT_TRANSPARENCY });
			canvas.fillArea({ ...area, top: height - TINT_LINE, height: TINT_LINE }, { hex });
		}
	}
}

/** Draws the bars of a line's tab stops, in the colour of its paragraph's mark. */
function drawBars({ canvas, layout }: Pen, { bars, block, line: { height } }: LineBox): void {
	const { hex } = layout.document.looks.paragraph(block).mark.colour;
	for (const left of bars) {
		canvas.line({ left, top: 0 }, { left, top: height }, { paint: { hex }, width: BAR_WIDTH });
	}
}

/** Draws what is behind the text of a line: its paragraph's frame, highlighting, the boxes round its text, the bars of its tab stops, and the tint of comments. */
function drawBehind(pen: Pen, box: LineBox): void {
	const { line, frame } = box;
	const { height } = line;
	if (frame !== undefined) drawFrame(pen.canvas, frame, height);
	for (const { left, width, look } of line.segments) {
		const hex = backgroundOf(look, pen.parts.highlight);
		if (hex !== null) pen.canvas.fillArea({ left, top: 0, width, height }, { hex });
	}
	for (const { left, width, border } of textBoxesIn(line)) {
		drawBorders(pen.canvas, { left, top: 0, width, height }, allSides(border));
	}
	drawBars(pen, box);
	if (pen.markup) drawTints(pen, box);
}

function drawLabel(pen: Pen, label: Label, baseline: number): void {
	const { text, left, width, look, face, image } = label;
	const { size, features, scale } = look;
	const drawPicture = image && pen.pictureAt(image);
	if (drawPicture) {
		drawPicture({ left, top: baseline - size, width, height: size });
		return;
	}
	const { hex: colour } = look.colour;
	const write = (part: string, at: number, isRightToLeft = false) => {
		const place = { left: at, baseline, ...(isRightToLeft && { isRightToLeft }) };
		pen.write({ text: part, face, size, colour, features, scale, ...place });
	};
	if (!label.isRightToLeft) {
		write(text, left);
		return;
	}
	let right = left + width;
	for (const part of partsFromRight(text)) {
		right -= (textWidth(part.text, face, size) * scale) / 100;
		write(part.text, right, part.isRightToLeft);
	}
}

/** Draws the line that marks a change, under what is inserted or through what is deleted. */
function drawChange({ canvas }: Pen, area: ChangeArea, baseline: number): void {
	const { line, left, width, size } = area;
	if (line === "none") return;
	const top = line === "through" ? baseline + size * DELETED : baseline + MARK_WIDTH;
	const hex = tokens[area.colour] ?? "#000000";
	canvas.line({ left, top }, { left: left + width, top }, { paint: { hex }, width: MARK_WIDTH });
}

function drawChanges(pen: Pen, placed: PlacedLine): void {
	const { canvas, layout } = pen;
	const { baseline, height } = placed.box.line;
	const areas = changeAreasIn(layout.document, placed);
	if (areas.length === 0) return;
	pen.mark(undefined, () => {
		const left = barPlaceIn(layout, placed);
		const paint = { hex: tokens["text-subtle"] ?? "#000000" };
		canvas.line({ left, top: 0 }, { left, top: height }, { paint, width: MARK_WIDTH });
		for (const area of areas) drawChange(pen, area, baseline);
	});
}

/** Draws a line of text in its place on the page. */
export function drawLine(pen: Pen, placed: PlacedLine): void {
	const { canvas, structure } = pen;
	const { block, label, line } = placed.box;
	canvas.within(movedBy(placed.left, placed.top), () => {
		pen.mark(undefined, () => drawBehind(pen, placed.box));
		if (label !== undefined) {
			pen.mark(structure.ofLabel(block), () => drawLabel(pen, label, line.baseline));
		}
		for (const stretch of stretchesOf(pen, placed)) drawStretch(pen, stretch, placed.box);
		if (pen.markup) drawChanges(pen, placed);
	});
}
