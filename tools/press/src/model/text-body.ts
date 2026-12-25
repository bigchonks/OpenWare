import { drawingUnits } from "./floating-object.ts";
import { pointsOf } from "./units.ts";
import {
	booleanAttribute,
	childElements,
	element,
	findChild,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** Where text is placed in a shape that is higher than it, each with its name in files. */
const ANCHORS = { top: "t", middle: "ctr", bottom: "b" } as const;

/** How all the text of a shape is turned, each with its name in files. */
const DIRECTIONS = { horizontal: "horz", "rotate-90": "vert", "rotate-270": "vert270" } as const;

/** The attribute that holds the margin at each side of a shape, and what it is without one, in the units of drawings. */
const MARGINS = {
	left: { name: "lIns", usual: 91_440 },
	right: { name: "rIns", usual: 91_440 },
	top: { name: "tIns", usual: 45_720 },
	bottom: { name: "bIns", usual: 45_720 },
} as const;

/** The elements that tell whether a shape is resized to fit its text, or its text to fit the shape. */
const FITS: ReadonlySet<string> = new Set(["a:noAutofit", "a:normAutofit", "a:spAutoFit"]);

export type TextAnchor = keyof typeof ANCHORS;
export type TextDirection = keyof typeof DIRECTIONS;
export type MarginSide = keyof typeof MARGINS;

export const TEXT_ANCHORS = Object.keys(ANCHORS) as TextAnchor[];
export const TEXT_DIRECTIONS = Object.keys(DIRECTIONS) as TextDirection[];
export const MARGIN_SIDES = Object.keys(MARGINS) as MarginSide[];

/** How text sits in a shape. */
export interface TextBody {
	/** How far the text stays from each side of the shape, in points. */
	readonly insets: Readonly<Record<MarginSide, number>>;
	readonly anchor: TextAnchor;
	readonly direction: TextDirection;
	/** Whether the shape is as high as its text. */
	readonly fits: boolean;
	/** Whether lines end at the shape's edge. */
	readonly wraps: boolean;
	/** Whether the text stays upright as the shape turns. */
	readonly staysUpright: boolean;
}

/** Some of what a type has, each left out or undefined for what stays. */
type Some<Whole> = { readonly [Key in keyof Whole]?: Whole[Key] | undefined };

/** What changes of a text body, all else staying as it is. */
export interface TextBodyChange extends Some<Omit<TextBody, "insets">> {
	readonly insets?: Some<TextBody["insets"]>;
}

/** Reads the wps:bodyPr of a shape, which may have none. */
export function readTextBody(body: XmlElement | undefined): TextBody {
	const { anchor, vert, wrap } = body?.attributes ?? {};
	const margin = (side: MarginSide) => {
		const { name, usual } = MARGINS[side];
		return pointsOf(numberAttribute(body, name, usual));
	};
	return {
		insets: {
			left: margin("left"),
			right: margin("right"),
			top: margin("top"),
			bottom: margin("bottom"),
		},
		anchor: TEXT_ANCHORS.find((each) => ANCHORS[each] === anchor) ?? "top",
		direction: TEXT_DIRECTIONS.find((each) => DIRECTIONS[each] === vert) ?? "horizontal",
		fits: findChild(body, "a:spAutoFit") !== undefined,
		wraps: wrap !== "none",
		staysUpright: booleanAttribute(body, "upright") ?? false,
	};
}

/** What a wps:bodyPr holds, with whether the shape fits its text where the schema has that: after the warp of the text. */
function withFit(body: XmlElement, fits: boolean): XmlElement {
	const others = childElements(body).filter(({ name }) => !FITS.has(name));
	const warps = others.filter(({ name }) => name === "a:prstTxWarp");
	const rest = others.filter((each) => !warps.includes(each));
	const fit = element(fits ? "a:spAutoFit" : "a:noAutofit");
	return withChildren(body, [...warps, fit, ...rest]);
}

/** The attributes of the margins that change. */
function marginAttributes(insets: TextBodyChange["insets"] = {}): Record<string, number> {
	return Object.fromEntries(
		MARGIN_SIDES.flatMap((side) => {
			const points = insets[side];
			return points === undefined ? [] : [[MARGINS[side].name, drawingUnits(points)]];
		}),
	);
}

/** A wps:bodyPr with some of what it tells changed. */
export function changeTextBody(body: XmlElement, change: TextBodyChange): XmlElement {
	const { anchor, direction, wraps, staysUpright, fits } = change;
	const attributes = {
		...(direction === undefined ? {} : { vert: DIRECTIONS[direction] }),
		...(wraps === undefined ? {} : { wrap: wraps ? "square" : "none" }),
		...marginAttributes(change.insets),
		...(anchor === undefined ? {} : { anchor: ANCHORS[anchor] }),
		...(staysUpright === undefined ? {} : { upright: staysUpright ? 1 : 0 }),
	};
	const changed = element(body.name, { ...body.attributes, ...attributes }, body.children);
	return fits === undefined ? changed : withFit(changed, fits);
}

/** The wps:bodyPr of a new shape, with the usual margins but for those given. */
export function newTextBody(change: TextBodyChange): XmlElement {
	const plain = element("wps:bodyPr", {
		...{ rot: 0, vert: "horz", wrap: "square" },
		...{ lIns: 91_440, tIns: 45_720, rIns: 91_440, bIns: 45_720 },
		...{ anchor: "t", anchorCtr: 0 },
	});
	return changeTextBody(plain, { fits: false, ...change });
}
