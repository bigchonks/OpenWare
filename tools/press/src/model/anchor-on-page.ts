import { type HeaderPlace, headerPlace, isSameHeader } from "./header-place.ts";
import type { LaidPage, Layout, PlacedLine, PlacedObject } from "./layout.ts";
import { isCell, paragraphIn, sameWhere, storyAt, type Where } from "./places.ts";
import type { ParagraphBlock, Story } from "./stories.ts";
import { booleanAttribute, childElements } from "./xml.ts";

/** What a floating object is anchored to, and the line that its place is measured from, or undefined for the page's corner. */
export interface PageAnchor {
	readonly block: ParagraphBlock;
	readonly line: PlacedLine | undefined;
}

/** The paragraph that an object with its top edge at `top` is anchored to: the last one of a text that starts above that on the page, or else the first one there. */
export function anchorOn(lines: readonly PlacedLine[], story: Story, top: number): PageAnchor {
	const own = lines.filter(({ box }) => sameWhere(box.block.story.where, story.where));
	const starts = own.filter(({ box }) => box.line.start === 0);
	// A page that a table fills shows nothing of the text itself.
	const line = starts.findLast((each) => each.top < top) ?? starts[0] ?? own[0] ?? lines[0];
	return { block: line?.box.block ?? paragraphIn(story, 1), line };
}

/** The text that the tables around a cell are in, or a text itself where it is no cell. */
function outsideTables(where: Where): Where {
	return isCell(where) ? outsideTables(where.in ?? null) : where;
}

/** The lines of a text that a page shows, or undefined for a text whose objects keep their anchors, such as a note. */
function linesFor(page: LaidPage, where: Where): readonly PlacedLine[] | undefined {
	if (where === null) return page.body.lines;
	const place: HeaderPlace | undefined = headerPlace(where);
	if (place === undefined || !isSameHeader(page[place.side].place, place)) return undefined;
	return page[place.side].lines;
}

/** What a floating object is anchored to now. */
export function ownAnchor(layout: Layout, { anchored }: PlacedObject): PageAnchor {
	const { paragraph } = anchored;
	return { block: paragraph, line: layout.lines.get(paragraph)?.[0] };
}

/** What a floating object is anchored to once its top edge is at `top` on a page, by its place from 0: as before where its anchor is locked. */
export function movedAnchor(
	layout: Layout,
	placed: PlacedObject,
	{ page, top }: { readonly page: number; readonly top: number },
): PageAnchor {
	const { element, paragraph } = placed.anchored;
	const isLocked = booleanAttribute(childElements(element)[0], "locked") === true;
	const where = outsideTables(paragraph.story.where);
	const laid = layout.pages[page];
	const lines = isLocked || laid === undefined ? undefined : linesFor(laid, where);
	if (lines === undefined) return ownAnchor(layout, placed);
	return anchorOn(lines, storyAt(layout.document, where), top);
}
