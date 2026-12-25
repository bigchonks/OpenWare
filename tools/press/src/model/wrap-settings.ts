import type { PressWrapping } from "@openware/tool-sdk/headless";
import type { Point } from "../shared/turned-point.ts";
import { pointsOf } from "./units.ts";
import { childElements, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** The styles in which text goes round an object, or it over or under the text, as the menus list them. */
export const WRAPPINGS: readonly PressWrapping[] = [
	"in-line",
	"square",
	"tight",
	"through",
	"top-and-bottom",
	"behind",
	"in-front",
];

/** The sides of an object that text goes on, each with its name in files. */
export const WRAP_SIDES = {
	both: "bothSides",
	left: "left",
	right: "right",
	largest: "largest",
} as const;

export type WrapSides = keyof typeof WRAP_SIDES;

/** The sides of an object that text keeps a distance from, each with its attribute in files. */
export const DISTANCES = { top: "distT", bottom: "distB", left: "distL", right: "distR" } as const;

export type DistanceSide = keyof typeof DISTANCES;

/** How text goes round an object. */
export interface WrapSettings {
	readonly sides: WrapSides;
	/** How far text stays away from each side, in points. */
	readonly distances: Readonly<Record<DistanceSide, number>>;
	/** The outline that text follows, as shares of the object's frame, or undefined for a file that has none. */
	readonly outline: readonly Point[] | undefined;
}

/** What an object in line gets once text goes round it. */
const USUAL_WRAP: WrapSettings = {
	sides: "both",
	distances: { top: 0, bottom: 0, left: 9, right: 9 },
	outline: undefined,
};

/** What a wrap outline's points are a share of. */
export const OUTLINE_UNITS = 21_600;

/** The most points of an outline that are followed. */
const MOST_POINTS = 1000;

/** The elements of a wp:anchor that tell how text goes round it, by what they stand for. wp:wrapNone is both others. */
const WRAPS: Readonly<Record<string, PressWrapping>> = {
	"wp:wrapSquare": "square",
	"wp:wrapTight": "tight",
	"wp:wrapThrough": "through",
	"wp:wrapTopAndBottom": "top-and-bottom",
};

export function isWrapElement({ name }: XmlElement): boolean {
	return name === "wp:wrapNone" || Object.hasOwn(WRAPS, name);
}

/** The way that a wp:inline or wp:anchor has text go round it. */
export function wrappingOf(frame: XmlElement): PressWrapping {
	if (frame.name === "wp:inline") return "in-line";
	const wrap = childElements(frame).find(isWrapElement);
	const known = wrap && WRAPS[wrap.name];
	if (known !== undefined) return known;
	return ["1", "true", "on"].includes(frame.attributes.behindDoc ?? "") ? "behind" : "in-front";
}

function readOutline(wrap: XmlElement | undefined): readonly Point[] | undefined {
	const points = childElements(findChild(wrap, "wp:wrapPolygon")).slice(0, MOST_POINTS);
	if (points.length < 3) return undefined;
	return points.map((point) => ({
		x: numberAttribute(point, "x", 0) / OUTLINE_UNITS,
		y: numberAttribute(point, "y", 0) / OUTLINE_UNITS,
	}));
}

/** Reads how text goes round an object from its wp:inline or wp:anchor. */
export function readWrap(frame: XmlElement): WrapSettings {
	if (frame.name === "wp:inline") return USUAL_WRAP;
	const wrap = childElements(frame).find(isWrapElement);
	const written = wrap?.attributes.wrapText;
	const names = Object.keys(WRAP_SIDES) as WrapSides[];
	const distance = (side: DistanceSide) =>
		Math.max(0, pointsOf(numberAttribute(frame, DISTANCES[side], 0)));
	return {
		sides: names.find((name) => WRAP_SIDES[name] === written) ?? "both",
		distances: {
			top: distance("top"),
			bottom: distance("bottom"),
			left: distance("left"),
			right: distance("right"),
		},
		outline: readOutline(wrap),
	};
}
