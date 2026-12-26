import { pointsOf } from "./units.ts";
import { childrenNamed, numberAttribute, type XmlElement } from "./xml.ts";

/** How the text after a tab lines up with its stop, as a:tab's algn calls it. */
type TabAlignment = "l" | "ctr" | "r" | "dec";

/** A tab stop of a paragraph, in points from the text's left edge. */
export interface TabStop {
	readonly position: number;
	readonly alignment: TabAlignment;
}

/** Where the tabs of a paragraph go. */
export interface TabStops {
	readonly stops: readonly TabStop[];
	/** The space in points between the stops after the last one set. */
	readonly every: number;
}

/** What stands around a tab in its line. Lengths are points. */
interface TabPlace {
	/** Where the tab starts. */
	readonly from: number;
	/** Where the paragraph's lines after its first start, which a line that hangs out of it stops at too. */
	readonly marginLeft: number;
	/** The width of the text up to the next tab, and of what of it comes before its decimal point. */
	readonly width: number;
	readonly beforePoint: number;
}

/** The space between the stops of a paragraph that gives none. */
export const USUAL_TAB = 72;

/** The most tab stops that Office Open XML lets a paragraph have. */
export const MOST_TABS = 32;

/** How near a stop a tab counts as being at it, in points. */
const AT_STOP = 0.01;

const ALIGNMENTS: readonly TabAlignment[] = ["l", "ctr", "r", "dec"];

/** The tab stops that an a:tabLst holds, from left to right. */
export function readStops(list: XmlElement | undefined): TabStop[] {
	const stops = childrenNamed(list, "a:tab").map((tab) => ({
		position: pointsOf(numberAttribute(tab, "pos", 0)),
		alignment: ALIGNMENTS.find((each) => each === tab.attributes.algn) ?? "l",
	}));
	return stops.sort((one, other) => one.position - other.position);
}

/** The first stop after a place: one that is set, or else one of the usual ones. */
function nextStop({ stops, every }: TabStops, { from, marginLeft }: TabPlace): TabStop {
	const after = stops.find(({ position }) => position > from + AT_STOP);
	const isHanging = marginLeft > from + AT_STOP;
	if (isHanging && (after === undefined || after.position > marginLeft)) {
		return { position: marginLeft, alignment: "l" };
	}
	if (after !== undefined) return after;
	const step = every > 0 ? every : USUAL_TAB;
	return { position: (Math.floor((from + AT_STOP) / step) + 1) * step, alignment: "l" };
}

/** Where the text after a tab starts, in points from the text's left edge. Text too long to line up with its stop starts at once. */
export function afterTab(tabs: TabStops, place: TabPlace): number {
	const { position, alignment } = nextStop(tabs, place);
	const before = {
		l: 0,
		ctr: place.width / 2,
		r: place.width,
		dec: place.beforePoint,
	};
	return Math.max(place.from, position - before[alignment]);
}
