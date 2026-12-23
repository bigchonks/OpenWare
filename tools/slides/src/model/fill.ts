import type { SlidesColour, SlidesFill, SlidesLine } from "@openware/tool-sdk/headless";
import { colourInside, type DrawingContext } from "./colour.ts";
import type { Theme } from "./theme.ts";
import { pointsOf } from "./units.ts";
import {
	booleanAttribute,
	childElements,
	childrenNamed,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

interface GradientStop {
	/** Its place along the gradient, from 0 to 1. */
	readonly position: number;
	readonly colour: SlidesColour;
}

/** A gradient: its stops, and its angle in degrees clockwise from left to right, or null for one that spreads from the centre. */
export interface Gradient {
	readonly stops: readonly GradientStop[];
	readonly angle: number | null;
}

/** A fill as the state tells it, with what drawing it takes. */
export interface DrawnFill extends SlidesFill {
	readonly gradient: Gradient | null;
	/** The path of a picture fill's image. */
	readonly image: string | null;
}

/** An arrow at an end of a line, as a:headEnd or a:tailEnd gives it. */
export interface LineArrow {
	/** Its type, such as triangle. */
	readonly type: string;
	/** How wide and how long it is: sm, med or lg. */
	readonly width: string;
	readonly length: string;
}

/** A line as the state tells it, with what drawing it takes. */
export interface DrawnLine extends SlidesLine {
	readonly gradient: Gradient | null;
	/** Its a:prstDash, such as dash; solid for an unbroken line. */
	readonly dash: string;
	/** The arrows where it starts and where it ends, or null for an end without one. */
	readonly startArrow: LineArrow | null;
	readonly endArrow: LineArrow | null;
}

export const NO_FILL: DrawnFill = { kind: "none", colour: null, gradient: null, image: null };
const BACKGROUND_FILL: DrawnFill = { ...NO_FILL, kind: "background" };
const NO_LINE: DrawnLine = {
	kind: "none",
	colour: null,
	gradient: null,
	width: 0,
	dash: "solid",
	startArrow: null,
	endArrow: null,
};

function readGradient(fill: XmlElement, context: DrawingContext): Gradient {
	const stops = childrenNamed(findChild(fill, "a:gsLst"), "a:gs").flatMap((stop) => {
		const colour = colourInside(stop, context);
		const position = numberAttribute(stop, "pos", 0) / 100_000;
		return colour === undefined ? [] : [{ position, colour }];
	});
	const linear = findChild(fill, "a:lin");
	const spreads = findChild(fill, "a:path") !== undefined;
	return {
		stops: stops.sort((a, b) => a.position - b.position),
		angle: spreads ? null : numberAttribute(linear, "ang", 0) / 60_000,
	};
}

/** The path of the image that a picture's or picture fill's a:blip shows, or null when the file holds none. */
export function imageOf(fill: XmlElement | undefined, context: DrawingContext): string | null {
	const id = findChild(fill, "a:blip")?.attributes["r:embed"] ?? "";
	return context.images.get(id) ?? null;
}

const FILLS: Readonly<
	Record<string, (fill: XmlElement, context: DrawingContext) => Partial<DrawnFill>>
> = {
	"a:noFill": () => ({ kind: "none" }),
	"a:solidFill": (fill, context) => ({
		kind: "solid",
		colour: colourInside(fill, context) ?? null,
	}),
	"a:gradFill": (fill, context) => ({ kind: "gradient", gradient: readGradient(fill, context) }),
	"a:blipFill": (fill, context) => ({ kind: "picture", image: imageOf(fill, context) }),
	"a:pattFill": () => ({ kind: "pattern" }),
	"a:grpFill": () => ({ kind: "group" }),
};

/** The names of the elements that fill a shape, a line or text. */
export const FILL_ELEMENTS: readonly string[] = Object.keys(FILLS);

/** The fill element among an element's children, such as a:solidFill in p:spPr. */
function fillElement(properties: XmlElement | undefined): XmlElement | undefined {
	return childElements(properties).find((each) => Object.hasOwn(FILLS, each.name));
}

function drawFill(fill: XmlElement, context: DrawingContext): DrawnFill {
	return { ...NO_FILL, ...FILLS[fill.name]?.(fill, context) };
}

/** The format a style reference names by its idx, counting from 1, in one of the theme's lists. */
function themeFormat(theme: Theme, list: string, index: number): XmlElement | undefined {
	return childElements(findChild(theme.formats, list))[index - 1];
}

/** The fill that a p:style's a:fillRef or a background's p:bgRef names; from 1,001 on the theme's background fills. */
export function referencedFill(
	reference: XmlElement | undefined,
	context: DrawingContext,
): DrawnFill {
	const index = numberAttribute(reference, "idx", 0);
	const format =
		index > 1000
			? themeFormat(context.theme, "a:bgFillStyleLst", index - 1000)
			: themeFormat(context.theme, "a:fillStyleLst", index);
	if (format === undefined) return NO_FILL;
	return drawFill(format, { ...context, passed: colourInside(reference, context) });
}

/** The fill an object's or background's properties give it themselves, or undefined when they give none. */
export function ownFill(
	properties: XmlElement | undefined,
	context: DrawingContext,
): DrawnFill | undefined {
	const fill = fillElement(properties);
	return fill === undefined ? undefined : drawFill(fill, context);
}

/** The fill that a shape's p:sp gives it, with its p:spPr as `properties`: the slide's background, its own fill, or undefined when it gives none. */
export function shapeFill(
	shape: XmlElement,
	properties: XmlElement | undefined,
	context: DrawingContext,
): DrawnFill | undefined {
	if (booleanAttribute(shape, "useBgFill")) return BACKGROUND_FILL;
	return ownFill(properties, context);
}

function readArrow(end: XmlElement | undefined): LineArrow | null {
	const { type = "none", w: width = "med", len: length = "med" } = end?.attributes ?? {};
	return type === "none" ? null : { type, width, length };
}

/** The line that an object's a:ln gives over the one its style's a:lnRef names. */
export function readLine(
	own: XmlElement | undefined,
	reference: XmlElement | undefined,
	context: DrawingContext,
): DrawnLine {
	const index = numberAttribute(reference, "idx", 0);
	const format = themeFormat(context.theme, "a:lnStyleLst", index);
	const passed = colourInside(reference, context);
	const fill = ownFill(own, context) ?? ownFill(format, { ...context, passed }) ?? NO_FILL;
	if (fill.kind !== "solid" && fill.kind !== "gradient") return NO_LINE;
	const dash = findChild(own, "a:prstDash") ?? findChild(format, "a:prstDash");
	return {
		kind: fill.kind,
		colour: fill.colour,
		gradient: fill.gradient,
		width: pointsOf(numberAttribute(own, "w", numberAttribute(format, "w", 9525))),
		dash: dash?.attributes.val ?? "solid",
		startArrow: readArrow(findChild(own, "a:headEnd") ?? findChild(format, "a:headEnd")),
		endArrow: readArrow(findChild(own, "a:tailEnd") ?? findChild(format, "a:tailEnd")),
	};
}
