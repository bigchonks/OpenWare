import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { wholeNumber } from "../../model/arguments.ts";
import { chosenShape } from "../../model/chosen-shape.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, select } from "../../model/document.ts";
import { type Change, replaceRange } from "../../model/edit-text.ts";
import { editedHeader } from "../../model/edited-header.ts";
import { loadWantedFonts } from "../../model/fonts.ts";
import { frameBounds } from "../../model/frame-bounds.ts";
import { headerPlace } from "../../model/header-place.ts";
import type { PagePoint } from "../../model/hit-test.ts";
import { contentOf } from "../../model/inline.ts";
import { type LaidPage, type Layout, layOut, type PlacedLine } from "../../model/layout.ts";
import { type OpenDocument, openDocument } from "../../model/open-document.ts";
import { option } from "../../model/options.ts";
import { type OfficePackage, withPart } from "../../model/package.ts";
import { pointArgument } from "../../model/page-arguments.ts";
import { paragraphWith, propertiesIn } from "../../model/paragraph-parts.ts";
import { namedStops, readTabStops, withTabStops } from "../../model/paragraph-tabs.ts";
import { lengthOf } from "../../model/places.ts";
import { propertiesOf, withoutProperties, withProperty } from "../../model/properties.ts";
import { cursorAt } from "../../model/selection.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { type ParagraphBlock, replaceBlocks } from "../../model/stories.ts";
import { usesFinger } from "../../model/touch.ts";
import { insertedParagraphs } from "../../model/tracked-text.ts";
import { view } from "../../model/view.ts";
import { element, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { type Aim, aimAcross } from "./logic/aim-across.ts";

const CLICK = "text.click-and-type";

/** What w:jc calls each way that text is aligned. */
const WRITTEN_AIMS: Readonly<Record<Aim, string>> = {
	left: "left",
	centre: "center",
	right: "right",
};

/** The least room before text that a tab fills, in points. */
const LEAST_TAB = 1;

/** How near two heights may be and count as the same, in points. */
const ROUNDING = 0.01;

/** An empty place below the text of the last page, or on the line of the empty paragraph that ends it. */
interface EmptyPlace {
	readonly page: number;
	/** How far down the page it is, and how far from the left edge of its column. */
	readonly y: number;
	readonly x: number;
	readonly aim: Aim;
	/** Whether it is on the line of the last paragraph, which is empty. */
	readonly isOnLast: boolean;
}

/** The paragraph that ends the body, or undefined where that ends otherwise. */
function lastParagraph({ body }: OpenDocument): ParagraphBlock | undefined {
	const last = body.blocks.at(-1);
	return last?.kind === "paragraph" ? last : undefined;
}

/** The last line of the body, or undefined where no page shows it. */
function lastLine(layout: Layout): PlacedLine | undefined {
	const last = lastParagraph(layout.document);
	return last && layout.lines.get(last)?.at(-1);
}

function bottomOf({ top, box }: PlacedLine): number {
	return top + box.height;
}

// Finding the place

/** Where the room for the text of a page ends: above its footer and its notes, or at its edge in a view that has neither. */
function floorOf({ frame }: Layout, page: LaidPage): number {
	const notes = [...page.notes, ...page.rules].map(({ top }) => top);
	return Math.min(frame?.isEndless ? page.height : page.bottom, ...notes);
}

interface Area {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

function holds({ left, top, width, height }: Area, { x, y }: PagePoint): boolean {
	return left <= x && x <= left + width && top <= y && y <= top + height;
}

/** Whether an object of the body or a cell of a table is at a point of a page. */
function isCovered({ objects, body }: LaidPage, point: PagePoint): boolean {
	const isOnCell = body.cells.some((cell) => holds({ ...cell, width: cell.frame.width }, point));
	return (
		isOnCell ||
		objects.some(({ anchored, drawing, left, top }) => {
			const { width, height, rotation, hidden } = drawing;
			const isOfPage = headerPlace(anchored.paragraph.story.where) !== undefined;
			if (hidden || isOfPage) return false;
			return holds(frameBounds({ left, top, width, height, rotation }), point);
		})
	);
}

/** The empty place at a point of a page, or undefined where text, an object or a margin is. */
function emptyPlace(layout: Layout, point: PagePoint): EmptyPlace | undefined {
	const { page, y } = point;
	const laid = layout.pages[page];
	const line = lastLine(layout);
	if (laid === undefined || line?.page !== page || page !== layout.pages.length - 1)
		return undefined;
	const { columnWidth, block } = line.box;
	const x = point.x - line.left;
	if (x < 0 || x > columnWidth || y > floorOf(layout, laid)) return undefined;
	const isOnLast = y < bottomOf(line);
	if (isOnLast && (y < line.top || lengthOf(block) > 0)) return undefined;
	if (isCovered(laid, point)) return undefined;
	return { page, x, y, aim: aimAcross(x, columnWidth), isOnLast };
}

/** Whether a double-click starts no text on a page now. */
function isOff(): boolean {
	const showsPages = view() === "print-layout" || view() === "web-layout";
	return isReadOnly() || !showsPages || !option("clickAndType");
}

/** The empty place at a point where a double-click starts text now. */
function typingPlace(point: PagePoint): EmptyPlace | undefined {
	return isOff() ? undefined : emptyPlace(shownLayout(), point);
}

// Starting to type there

/** The document's package with empty Normal paragraphs after the last one. */
function withEmptyParagraphs({ pack, body }: OpenDocument, count: number): OfficePackage {
	const last = body.blocks.at(-1);
	if (last === undefined || count === 0) return pack;
	const empty = insertedParagraphs(Array.from({ length: count }, () => element("w:p")));
	return withPart(
		pack,
		body.part,
		replaceBlocks(body, new Map([[last.element, [last.element, ...empty]]])),
	);
}

/** Tells where the last line stands once some empty paragraphs are added. */
function lineFinder(layout: Layout): (count: number) => PlacedLine | undefined {
	const { document, marks, frame } = layout;
	return (count) =>
		lastLine(layOut(openDocument(withEmptyParagraphs(document, count)), marks, frame));
}

/** How many empty paragraphs it takes until a line reaches the height of a place, or 0 where its page has no room for one. Where the page ends above the place, as many as it has room for. */
function countTo(layout: Layout, { page, y }: EmptyPlace): number {
	const lineAfter = lineFinder(layout);
	const isFar = (count: number) => lineAfter(count)?.page !== page;
	const [first, second] = [lineAfter(1), lineAfter(2)];
	if (first?.page !== page) return 0;
	const rest = y - ROUNDING - bottomOf(first);
	if (second?.page !== page || rest <= 0) return 1;
	let count = 1 + Math.ceil(rest / (second.top - first.top));
	// The page may end above that line, or an object may have moved one before it down.
	const reaches = (line: PlacedLine | undefined) =>
		line?.page !== page || bottomOf(line) >= y - ROUNDING;
	while (count > 1 && reaches(lineAfter(count - 1))) count -= 1;
	return isFar(count) ? count - 1 : count;
}

/** A paragraph's own properties with a tab stop that the first tab in it goes to. */
function withStopAt(
	{ looks }: OpenDocument,
	block: ParagraphBlock,
	own: XmlElement,
	position: number,
): XmlElement {
	const plain = propertiesOf(withoutProperties(own, "w:tabs"));
	const inherited = namedStops(readTabStops(looks.propertiesIn(block, plain).get("w:tabs")));
	const stop = { position, alignment: "Left", leader: "None" } as const;
	const after = inherited.filter((each) => each.position > position);
	return withTabStops(own, { inherited, wanted: [stop, ...after] });
}

/** The last paragraph, which is empty, aligned or tabbed to a place, with the cursor there. */
function aimLast(document: OpenDocument, block: ParagraphBlock, { x, aim }: EmptyPlace): Change {
	const { align, indent } = document.looks.paragraph(block).look;
	const before = propertiesIn(block.element);
	const own =
		align === aim ? before : withProperty(before, element("w:jc", { "w:val": WRITTEN_AIMS[aim] }));
	const isTabbed = aim === "left" && x - indent.left - indent.firstLine >= LEAST_TAB;
	const properties = isTabbed ? withStopAt(document, block, own, x) : own;
	const place = { in: null, paragraph: block.number, offset: 0 };
	if (properties === before) return { pack: document.pack, selection: cursorAt(place) };
	const aimed = paragraphWith(block.element.attributes, properties, contentOf(block.element));
	const { part } = document.body;
	const changed = replaceBlocks(document.body, new Map([[block.element, [aimed]]]));
	const pack = withPart(document.pack, part, changed);
	if (!isTabbed) return { pack, selection: cursorAt(place) };
	const { number } = block;
	const range = { in: null, paragraph: number, start: 0, to: number, end: 0 };
	return replaceRange(openDocument(pack), range, "\t");
}

/** What starting to type at a place makes of the document, or undefined where its page has no room for a line. */
function changeAt(layout: Layout, place: EmptyPlace): Change | undefined {
	const count = place.isOnLast ? 0 : countTo(layout, place);
	if (count === 0 && !place.isOnLast) return undefined;
	const document = openDocument(withEmptyParagraphs(layout.document, count));
	const last = lastParagraph(document);
	return last && aimLast(document, last, place);
}

/** Puts the cursor at an empty place at a point, or changes nothing where there is none. */
async function startTyping(point: PagePoint): Promise<void> {
	if (typingPlace(point) === undefined) return;
	// Laying the new paragraphs out once asks for their fonts.
	lineFinder(shownLayout())(1);
	await loadWantedFonts();
	const place = typingPlace(point);
	const change = place && changeAt(shownLayout(), place);
	if (change === undefined) return;
	const repeat = () => void startTyping(point);
	if (change.pack === currentDocument().pack) select(change.selection);
	else applyEdit({ ...change, name: t("click-and-type.name"), repeat });
}

/** The point that arguments give, on the last page where they name none. */
function pointGiven(args: Arguments): PagePoint {
	const { pages } = shownLayout();
	const number = args.page === undefined ? pages.length : wholeNumber(args, "page");
	const page = pages[number - 1];
	if (page === undefined) throw new Error(t("problem.no-page", { number }));
	return { page: number - 1, ...pointArgument(args, ["left", "top"], page) };
}

export const commands: Commands = {
	[CLICK]: { run: (args) => startTyping(pointGiven(args)), disabled: isOff },
};

// The interface

/** Starts typing where an empty place is double-clicked. Tells whether one is. */
export function typeWhereClicked(session: HeadlessSession, point: PagePoint): boolean {
	if (typingPlace(point) === undefined) return false;
	void runCommand(session, CLICK, { page: point.page + 1, left: point.x, top: point.y });
	return true;
}

/** How text that a double-click at a point starts is aligned, or undefined where it starts none. */
export function aimAt(point: PagePoint): Aim | undefined {
	const isBusy = usesFinger() || chosenShape() !== null || editedHeader() !== undefined;
	return isBusy ? undefined : typingPlace(point)?.aim;
}
