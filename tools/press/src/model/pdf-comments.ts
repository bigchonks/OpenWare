import { themeFor } from "@openware/tool-sdk/theme";
import { t } from "../text.ts";
import type { CommentThread, Remark } from "./comments.ts";
import { fitCards } from "./fit-cards.ts";
import { type FontFace, faceFor } from "./fonts.ts";
import type { LaidPage, Layout } from "./layout.ts";
import { offsetToX } from "./lines.ts";
import { lineAt } from "./movement.ts";
import { type Area, movedBy } from "./pdf-canvas.ts";
import { markColour } from "./pdf-line.ts";
import { drawPage } from "./pdf-page.ts";
import type { Pen } from "./pdf-pen.ts";
import { drawText, textWidth } from "./pdf-text.ts";
import { wrapText } from "./wrap-text.ts";

/** The width of the margin that comments stand in, and of what is left free round and in their cards. */
const MARGIN = 200;
const GAP = 8;
const PADDING = 8;
const EDGE = 0.75;
/** The width of the line at a card's side in its author's colour. */
const STRIPE = 2;

const SIZE = 9;
const LINE_HEIGHT = 12.5;
/** Where the baseline of a line is, from its top. */
const BASELINE = 9.5;

const { tokens } = themeFor("light");
const TEXT = tokens.text ?? "#000000";
const MUTED = tokens["text-muted"] ?? "#000000";
const PAPER = "#FFFFFF";
const DESK = tokens["surface-sunken"] ?? "#EEEEEE";
const BORDER = tokens["border-strong"] ?? "#888888";

interface CardLine {
	readonly text: string;
	readonly face: FontFace;
	readonly colour: string;
	readonly top: number;
}

/** A comment and its replies as they stand beside the page. */
interface CommentCard {
	readonly thread: CommentThread;
	readonly lines: readonly CardLine[];
	readonly height: number;
}

function dateText(date: string): string {
	const time = new Date(date);
	if (date === "" || Number.isNaN(time.getTime())) return "";
	return time.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** The card of a comment. Those that are asked for before the fonts are loaded ask for these. */
export function commentCard(thread: CommentThread): CommentCard {
	const plain = faceFor({ font: "Inter", bold: false, italic: false });
	const bold = faceFor({ font: "Inter", bold: true, italic: false });
	const width = MARGIN - 2 * GAP - 2 * PADDING;
	const lines: CardLine[] = [];
	let top = PADDING;
	const add = (text: string, face: FontFace, colour: string) => {
		for (const line of wrapText(text, width, (each) => textWidth(each, face, SIZE))) {
			lines.push({ text: line, face, colour, top });
			top += LINE_HEIGHT;
		}
	};
	const addRemark = ({ author, date, text }: Remark) => {
		add(author, bold, TEXT);
		const when = dateText(date);
		if (when !== "") add(when, plain, MUTED);
		add(text, plain, TEXT);
	};
	addRemark(thread.first);
	for (const reply of thread.replies) {
		top += PADDING;
		addRemark(reply);
	}
	if (thread.resolved) add(t("comments.resolved"), plain, MUTED);
	return { thread, lines, height: top + PADDING };
}

/** Draws a card whose corner is that of the canvas. */
function drawCard(pen: Pen, { thread, lines, height }: CommentCard): void {
	const { canvas, fonts, layout, tags, structure } = pen;
	const area = { left: 0, top: 0, width: MARGIN - 2 * GAP, height };
	const outline = `M0 0L${area.width} 0L${area.width} ${height}L0 ${height}Z`;
	tags.mark(canvas, undefined, () => {
		canvas.path(outline, { hex: PAPER }, { paint: { hex: BORDER }, width: EDGE });
		const hex = markColour(layout.document, thread.first.author);
		canvas.fillArea({ ...area, width: STRIPE }, { hex });
	});
	tags.mark(canvas, structure.ofComment(thread), () => {
		for (const { top, ...line } of lines) {
			const place = { left: PADDING, baseline: top + BASELINE };
			drawText(canvas, fonts, { ...line, ...place, size: SIZE });
		}
	});
}

/** The cards of the comments on a page, each with the end of the line on the page that it starts in. */
function cardsOn(layout: Layout, cards: readonly CommentCard[], place: number) {
	return cards.flatMap((card) => {
		const { start } = card.thread;
		const line = lineAt(layout, start);
		if (line?.page !== place) return [];
		const { left, top, box } = line;
		return [{ card, left: left + offsetToX(box.line, start.offset), top, height: box.line.height }];
	});
}

/** Draws a page with a margin beside it for the comments on it, all in the room that the page alone takes. */
export function drawCommentedPage(
	pen: Pen,
	place: number,
	{ page, cards }: { page: LaidPage; cards: readonly CommentCard[] },
): void {
	const { canvas, layout, tags, links } = pen;
	const shrunk = page.width / (page.width + MARGIN);
	const whole: Area = { left: 0, top: 0, width: page.width / shrunk, height: page.height / shrunk };
	const above = (whole.height - page.height) / 2;
	const shown = cardsOn(layout, cards, place);
	const wanted = shown.map(({ card, top }) => ({ wanted: above + top, height: card.height }));
	const { tops, scale } = fitCards(wanted, { gap: GAP, room: whole.height });
	canvas.within([shrunk, 0, 0, shrunk, 0, 0], () => {
		const margin = { ...whole, left: page.width, width: MARGIN };
		tags.mark(canvas, undefined, () => canvas.fillArea(margin, { hex: DESK }));
		canvas.within(movedBy(0, above), () => {
			links.addPage(place, canvas);
			drawPage(pen, page);
		});
		for (const [at, { card, left, top, height }] of shown.entries()) {
			const [cardTop, cardLeft] = [(tops[at] ?? 0) * scale, page.width + GAP];
			tags.mark(canvas, undefined, () => {
				const hex = markColour(layout.document, card.thread.first.author);
				const look = { paint: { hex }, width: EDGE, dashes: [2, 2] };
				const [bottom, edge] = [above + top + height, page.width - GAP];
				canvas.line({ left, top: bottom }, { left: edge, top: bottom }, look);
				const end = { left: cardLeft, top: cardTop + PADDING * scale };
				canvas.line({ left: edge, top: bottom }, end, look);
			});
			canvas.within([scale, 0, 0, scale, cardLeft, cardTop], () => drawCard(pen, card));
		}
	});
}
