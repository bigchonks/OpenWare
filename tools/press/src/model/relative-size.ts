import type { PressMargins } from "@openware/tool-sdk/headless";
import { childrenNamed, element, findChild, textInside, type XmlElement } from "./xml.ts";

/** The side of an object that a relative size sets: H for its width and V for its height, as files name them. */
export type SizeAxis = "H" | "V";

/** A side of an object as a share of something on its page. */
export interface RelativeSize {
	/** Its relativeFrom, such as page, margin or leftMargin. */
	readonly from: string;
	/** Above 0. */
	readonly percent: number;
}

/** A page as relative sizes are measured on it. */
export interface SizingPage {
	readonly width: number;
	readonly height: number;
	/** Its margins as they are drawn. */
	readonly margins: PressMargins;
	/** Whether its number is even, so that its inside edge is the right one. */
	readonly isEven: boolean;
}

const UNITS_IN_PERCENT = 1000;

const LENGTHS: Readonly<Record<SizeAxis, Readonly<Record<string, (page: SizingPage) => number>>>> =
	{
		H: {
			page: ({ width }) => width,
			margin: ({ width, margins }) => width - margins.left - margins.right,
			leftMargin: ({ margins }) => margins.left,
			rightMargin: ({ margins }) => margins.right,
			insideMargin: ({ margins, isEven }) => (isEven ? margins.right : margins.left),
			outsideMargin: ({ margins, isEven }) => (isEven ? margins.left : margins.right),
		},
		V: {
			page: ({ height }) => height,
			margin: ({ height, margins }) => height - margins.top - margins.bottom,
			topMargin: ({ margins }) => margins.top,
			bottomMargin: ({ margins }) => margins.bottom,
			insideMargin: ({ margins }) => margins.top,
			outsideMargin: ({ margins }) => margins.bottom,
		},
	};

/** The points that a relative size is a percentage of on a page. */
export function lengthOnPage(axis: SizeAxis, from: string, page: SizingPage): number {
	const lengths = LENGTHS[axis];
	const length = Object.hasOwn(lengths, from) ? lengths[from] : lengths.margin;
	return Math.max(0, length?.(page) ?? 0);
}

/** The points that a relative size comes to on a page. */
export function relativeLength(
	axis: SizeAxis,
	{ from, percent }: RelativeSize,
	page: SizingPage,
): number {
	return (lengthOnPage(axis, from, page) * percent) / 100;
}

function shareName(axis: SizeAxis): string {
	return axis === "H" ? "wp14:pctWidth" : "wp14:pctHeight";
}

/** Reads the relative size of a floating object from its wp:anchor. One of 0 per cent stands for none. */
export function readRelativeSize(frame: XmlElement, axis: SizeAxis): RelativeSize | undefined {
	const size = findChild(frame, `wp14:sizeRel${axis}`);
	const share = Number.parseFloat(textInside(findChild(size, shareName(axis))));
	if (!(Number.isFinite(share) && share > 0)) return undefined;
	return { from: size?.attributes.relativeFrom ?? "page", percent: share / UNITS_IN_PERCENT };
}

/** The children of a wp:anchor, whose relative sizes come last, with other relative sizes. */
export function withRelativeSizes(
	frame: XmlElement,
	sizes: Readonly<Record<SizeAxis, RelativeSize | undefined>>,
): XmlElement {
	const old = new Set(
		(["H", "V"] as const).flatMap((axis) => childrenNamed(frame, `wp14:sizeRel${axis}`)),
	);
	const kept = frame.children.filter((child) => typeof child === "string" || !old.has(child));
	const added = (["H", "V"] as const).flatMap((axis) => {
		const size = sizes[axis];
		if (size === undefined) return [];
		const share = String(Math.round(size.percent * UNITS_IN_PERCENT));
		return [
			element(`wp14:sizeRel${axis}`, { relativeFrom: size.from }, [
				element(shareName(axis), {}, [share]),
			]),
		];
	});
	return { ...frame, children: [...kept, ...added] };
}
