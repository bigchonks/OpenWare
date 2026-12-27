import type { SlidesColour, SlidesFill } from "@openware/tool-sdk/headless";
import { blipImages } from "./blip.ts";
import { colourInside, type DrawingContext, themeColour } from "./colour.ts";
import { type ImageLayout, readImageLayout } from "./image-layout.ts";
import { withPassedColour } from "./pass-colour.ts";
import { type Pattern, patternPreset } from "./pattern-fill.ts";
import type { Theme } from "./theme.ts";
import type { Point } from "./turn-point.ts";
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

/** A gradient: its stops, and how they run. */
export interface Gradient {
	readonly stops: readonly GradientStop[];
	/** Degrees clockwise from left to right, or null for one that spreads from its focus. */
	readonly angle: number | null;
	/** The outlines in which one without an angle spreads. */
	readonly spread: "circle" | "rectangle";
	/** Where it spreads from, as shares across and down what it fills. */
	readonly focus: Point;
	/** Whether it turns with the shape it fills. */
	readonly turns: boolean;
}

/** A fill as the state tells it, with what drawing it takes. */
export interface DrawnFill extends SlidesFill {
	readonly gradient: Gradient | null;
	/** The path of a picture fill's image. */
	readonly image: string | null;
	/** How that image lies, or null for a fill that is no picture. */
	readonly layout: ImageLayout | null;
	readonly pattern: Pattern | null;
	/** The element it was read from, with the colour that a style passes on in its place; null for one with none. */
	readonly source: XmlElement | null;
}

export const NO_FILL: DrawnFill = {
	kind: "none",
	colour: null,
	gradient: null,
	image: null,
	layout: null,
	pattern: null,
	source: null,
};
const BACKGROUND_FILL: DrawnFill = { ...NO_FILL, kind: "background" };

/** The middle of what an a:path's a:fillToRect leaves inside of its insets, as a share of the length from `start` to `end`. */
function middleOf(area: XmlElement | undefined, start: string, end: string): number {
	const inset = (name: string) => numberAttribute(area, name, 0) / 100_000;
	return (inset(start) + 1 - inset(end)) / 2;
}

/** The gradient that an a:gradFill gives. */
export function readGradient(fill: XmlElement, context: DrawingContext): Gradient {
	const stops = childrenNamed(findChild(fill, "a:gsLst"), "a:gs").flatMap((stop) => {
		const colour = colourInside(stop, context);
		const position = numberAttribute(stop, "pos", 0) / 100_000;
		return colour === undefined ? [] : [{ position, colour }];
	});
	const linear = findChild(fill, "a:lin");
	const path = findChild(fill, "a:path");
	const area = findChild(path, "a:fillToRect");
	return {
		stops: stops.sort((a, b) => a.position - b.position),
		angle: path === undefined ? numberAttribute(linear, "ang", 0) / 60_000 : null,
		spread: ["rect", "shape"].includes(path?.attributes.path ?? "") ? "rectangle" : "circle",
		focus: { x: middleOf(area, "l", "r"), y: middleOf(area, "t", "b") },
		turns: booleanAttribute(fill, "rotWithShape") ?? true,
	};
}

/** The path of the image that a picture's or picture fill's a:blip shows, or null when the file holds none. */
export function imageOf(fill: XmlElement | undefined, context: DrawingContext): string | null {
	const images = blipImages(findChild(fill, "a:blip"));
	return images.flatMap((id) => context.images.get(id) ?? []).at(0) ?? null;
}

function readPattern(fill: XmlElement, context: DrawingContext): Pattern {
	return {
		preset: patternPreset(fill.attributes.prst),
		foreground: colourInside(findChild(fill, "a:fgClr"), context) ?? themeColour("tx1", context),
		background: colourInside(findChild(fill, "a:bgClr"), context) ?? themeColour("bg1", context),
	};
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
	"a:blipFill": (fill, context) => ({
		kind: "picture",
		image: imageOf(fill, context),
		layout: readImageLayout(fill),
	}),
	"a:pattFill": (fill, context) => ({ kind: "pattern", pattern: readPattern(fill, context) }),
	"a:grpFill": () => ({ kind: "group" }),
};

/** The names of the elements that fill a shape, a line or text. */
export const FILL_ELEMENTS: readonly string[] = Object.keys(FILLS);

/** The fill element among an element's children, such as a:solidFill in p:spPr. */
function fillElement(properties: XmlElement | undefined): XmlElement | undefined {
	return childElements(properties).find((each) => Object.hasOwn(FILLS, each.name));
}

function drawFill(fill: XmlElement, context: DrawingContext): DrawnFill {
	return { ...NO_FILL, source: fill, ...FILLS[fill.name]?.(fill, context) };
}

/** The format a style reference names by its idx, counting from 1, in one of the theme's lists. */
export function themeFormat(theme: Theme, list: string, index: number): XmlElement | undefined {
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
	const [passed] = childElements(reference);
	const drawn = drawFill(format, { ...context, passed: colourInside(reference, context) });
	return passed === undefined ? drawn : { ...drawn, source: withPassedColour(format, passed) };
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

/** The background a slide, layout, master or notes page has of its own, if any. */
export function readBackground(root: XmlElement, context: DrawingContext): DrawnFill | undefined {
	const background = findChild(root, "p:cSld/p:bg");
	if (background === undefined) return undefined;
	const reference = findChild(background, "p:bgRef");
	return reference === undefined
		? ownFill(findChild(background, "p:bgPr"), context)
		: referencedFill(reference, context);
}
