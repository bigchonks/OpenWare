import type { PressMargins } from "@openware/tool-sdk/headless";
import type { BorderFit, PageBorders, PageSide } from "./page-borders.ts";
import type { Area } from "./pdf-canvas.ts";
import { USUAL_FROM_TEXT } from "./text-spaces.ts";

/** How far a border is from the edge of the page where nothing says another distance, in points. */
export const USUAL_FROM_EDGE = 24;

/** A page border where it stands on its page. */
export interface PlacedPageBorder extends Pick<PageBorders, "sides" | "isInFront"> {
	/** The area that the middles of its sides are on the edges of. */
	readonly area: Area;
	/** Whether what reaches the margins is moved onto it. */
	readonly alignsEdges: boolean;
}

/** From where to where a header, a footer or the text of a page goes, from the page's top. */
interface Stretch {
	readonly top: number;
	readonly bottom: number;
}

/** What a border goes round on a page. */
export interface BorderedPage {
	readonly width: number;
	readonly height: number;
	readonly margins: PressMargins;
	readonly text: Stretch;
	/** Undefined for a page that shows none. */
	readonly header: Stretch | undefined;
	readonly footer: Stretch | undefined;
}

/** The places of the four sides of something, from the page's corner. */
type Edges = Readonly<Record<PageSide, number>>;

function textEdges({ width, margins, text, header, footer }: BorderedPage, fit: BorderFit): Edges {
	const above = fit.surroundsHeader ? header : undefined;
	const below = fit.surroundsFooter ? footer : undefined;
	return {
		top: Math.min(text.top, above?.top ?? text.top),
		bottom: Math.max(text.bottom, below?.bottom ?? text.bottom),
		left: margins.left,
		right: width - margins.right,
	};
}

/** Puts the border of a section on one of its pages. */
export function placePageBorder(
	{ sides, isFromEdge, isInFront }: PageBorders,
	page: BorderedPage,
	fit: BorderFit,
): PlacedPageBorder {
	const { width, height } = page;
	const edges = isFromEdge
		? { top: 0, bottom: height, left: 0, right: width }
		: textEdges(page, fit);
	/** How far the middle of a side is into the page from the edge it is measured from. */
	const inward = (side: PageSide) => {
		const usual = isFromEdge ? USUAL_FROM_EDGE : USUAL_FROM_TEXT[side];
		const reach = (sides[side]?.space ?? usual) + (sides[side]?.width ?? 0) / 2;
		return isFromEdge ? reach : -reach;
	};
	const left = edges.left + inward("left");
	const top = edges.top + inward("top");
	const area = {
		left,
		top,
		width: Math.max(0, edges.right - inward("right") - left),
		height: Math.max(0, edges.bottom - inward("bottom") - top),
	};
	return { sides, isInFront, area, alignsEdges: fit.alignsEdges && !isFromEdge };
}
