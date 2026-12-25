import type { PressFill, PressLine } from "@openware/tool-sdk/headless";
import { colourInside, type DrawingContext, type DrawnColour } from "./drawing-colour.ts";
import type { Theme } from "./theme.ts";
import { pointsOf } from "./units.ts";
import {
	childElements,
	childrenNamed,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

interface GradientStop {
	/** Its place along the gradient, from 0 to 1. */
	readonly position: number;
	readonly colour: DrawnColour;
}

/** A gradient: its stops, and its angle in degrees clockwise from left to right, or null for one that spreads from the centre. */
export interface Gradient {
	readonly stops: readonly GradientStop[];
	readonly angle: number | null;
}

/** A fill as the state tells it, with what drawing it takes. */
export interface DrawnFill extends PressFill {
	readonly colour: DrawnColour | null;
	readonly gradient: Gradient | null;
	/** The path of a picture fill's image. */
	readonly image: string | null;
}

/** An arrow at an end of a line, as a:headEnd or a:tailEnd gives it. */
export interface LineArrow {
	/** Its type, such as triangle; none for an end without an arrow. */
	readonly type: string;
	/** How wide and how long it is: sm, med or lg. */
	readonly width: string;
	readonly length: string;
}

/** A line as the state tells it, with what drawing it takes. */
export interface DrawnLine extends PressLine {
	readonly colour: DrawnColour | null;
	readonly gradient: Gradient | null;
	/** Its a:prstDash, such as dash; solid for an unbroken line. */
	readonly dash: string;
	/** The arrows where it starts and where it ends. */
	readonly startArrow: LineArrow;
	readonly endArrow: LineArrow;
}

export const NO_FILL: DrawnFill = { kind: "none", colour: null, gradient: null, image: null };
const NO_ARROW: LineArrow = { type: "none", width: "med", length: "med" };
const NO_LINE: DrawnLine = {
	kind: "none",
	colour: null,
	gradient: null,
	width: 0,
	dash: "solid",
	startArrow: NO_ARROW,
	endArrow: NO_ARROW,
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

/** The path of the SVG picture that a picture's a:blip shows where it can be drawn, or null for one without. */
export function vectorOf(fill: XmlElement | undefined, context: DrawingContext): string | null {
	const extensions = childrenNamed(findChild(fill, "a:blip/a:extLst"), "a:ext");
	const [vector] = extensions.flatMap((each) => findChild(each, "asvg:svgBlip") ?? []);
	return context.images.get(vector?.attributes["r:embed"] ?? "") ?? null;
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

/** The fill element among an element's children, such as a:solidFill in wps:spPr. */
export function fillElement(properties: XmlElement | undefined): XmlElement | undefined {
	return childElements(properties).find((each) => Object.hasOwn(FILLS, each.name));
}

function drawFill(fill: XmlElement, context: DrawingContext): DrawnFill {
	return { ...NO_FILL, ...FILLS[fill.name]?.(fill, context) };
}

/** The format a style reference names by its idx, counting from 1, in one of the theme's lists. */
export function themeFormat(theme: Theme, list: string, index: number): XmlElement | undefined {
	return childElements(findChild(theme.formats, list))[index - 1];
}

/** The theme's fill that a shape style's a:fillRef names; from 1,001 on its background fills. */
export function fillFormat(
	theme: Theme,
	reference: XmlElement | undefined,
): XmlElement | undefined {
	const index = numberAttribute(reference, "idx", 0);
	return index > 1000
		? themeFormat(theme, "a:bgFillStyleLst", index - 1000)
		: themeFormat(theme, "a:fillStyleLst", index);
}

/** The fill that a shape style's a:fillRef names, as it is drawn. */
export function referencedFill(
	reference: XmlElement | undefined,
	context: DrawingContext,
): DrawnFill {
	const format = fillFormat(context.theme, reference);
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

function readArrow(end: XmlElement | undefined): LineArrow {
	const { type = "none", w: width = "med", len: length = "med" } = end?.attributes ?? {};
	return { type, width, length };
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
	const find = (name: string) => findChild(own, name) ?? findChild(format, name);
	return {
		kind: fill.kind,
		colour: fill.colour,
		gradient: fill.gradient,
		width: pointsOf(numberAttribute(own, "w", numberAttribute(format, "w", 9525))),
		dash: find("a:prstDash")?.attributes.val ?? "solid",
		startArrow: readArrow(find("a:headEnd")),
		endArrow: readArrow(find("a:tailEnd")),
	};
}
