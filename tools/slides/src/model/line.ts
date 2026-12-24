import type { SlidesLine } from "@openware/tool-sdk/headless";
import { colourInside, type DrawingContext } from "./colour.ts";
import { type Gradient, NO_FILL, ownFill, themeFormat } from "./fill.ts";
import { sketchOf } from "./line-sketch.ts";
import { pointsOf } from "./units.ts";
import { childElements, findChild, numberAttribute, withChildren, type XmlElement } from "./xml.ts";

/** An arrow at an end of a line, as a:headEnd or a:tailEnd gives it. */
export interface LineArrow {
	/** Its type, such as triangle; none for an end without an arrow. */
	readonly type: string;
	/** How wide and how long it is: sm, med or lg. */
	readonly width: string;
	readonly length: string;
}

/** The elements that shape a line's corners. */
const JOINS: readonly string[] = ["a:round", "a:bevel", "a:miter"];

/** A line as the state tells it, with what drawing and changing it takes. */
export interface DrawnLine extends SlidesLine {
	readonly gradient: Gradient | null;
	/** Its a:prstDash, such as dash; solid for an unbroken line. */
	readonly dash: string;
	/** Its compound type as cmpd names it, such as dbl. */
	readonly compound: string;
	/** The ends of the line and of each dash as cap names them: flat, sq or rnd. */
	readonly cap: string;
	/** The name of the element that shapes its corners, such as a:miter. */
	readonly join: string;
	/** Its sketched style as PowerPoint's extension names it, such as lineSketchFreehand; lineSketchNone for a plain line. */
	readonly sketch: string;
	/** The arrows where it starts and where it ends. */
	readonly startArrow: LineArrow;
	readonly endArrow: LineArrow;
	/** The a:ln it was read from, the object's own or that of a placeholder it follows. */
	readonly source: XmlElement | undefined;
	/** The element of a solid line's colour, also of one that the object's style gives. */
	readonly colourElement: XmlElement | undefined;
}

function readArrow(end: XmlElement | undefined): LineArrow {
	const { type = "none", w: width = "med", len: length = "med" } = end?.attributes ?? {};
	return { type, width, length };
}

/** The colour of a line in a theme's format, with the colour that a style passes on in place of phClr. */
function passedColour(
	format: XmlElement | undefined,
	reference: XmlElement | undefined,
): XmlElement | undefined {
	const [colour] = childElements(findChild(format, "a:solidFill"));
	const [passed] = childElements(reference);
	if (colour?.attributes.val !== "phClr" || passed === undefined) return colour;
	return withChildren(passed, [...passed.children, ...colour.children]);
}

function joinOf(line: XmlElement | undefined): string | undefined {
	return childElements(line).find(({ name }) => JOINS.includes(name))?.name;
}

/** How a line is drawn whatever paints it: what `own` gives, and else the theme's format. */
function readStyle(own: XmlElement | undefined, format: XmlElement | undefined) {
	const find = (name: string) => findChild(own, name) ?? findChild(format, name);
	const attributes = { ...format?.attributes, ...own?.attributes };
	return {
		dash: find("a:prstDash")?.attributes.val ?? "solid",
		compound: attributes.cmpd ?? "sng",
		cap: attributes.cap ?? "flat",
		join: joinOf(own) ?? joinOf(format) ?? "a:miter",
		sketch: sketchOf(own),
		startArrow: readArrow(find("a:headEnd")),
		endArrow: readArrow(find("a:tailEnd")),
	};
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
	const ownPaint = ownFill(own, context);
	const fill = ownPaint ?? ownFill(format, { ...context, passed }) ?? NO_FILL;
	const [ownColour] = childElements(findChild(own, "a:solidFill"));
	const line = {
		...readStyle(own, format),
		source: own,
		colourElement: ownPaint === undefined ? passedColour(format, reference) : ownColour,
	};
	if (fill.kind !== "solid" && fill.kind !== "gradient") {
		return { ...line, kind: "none", colour: null, gradient: null, width: 0 };
	}
	return {
		...line,
		kind: fill.kind,
		colour: fill.colour,
		gradient: fill.gradient,
		width: pointsOf(numberAttribute(own, "w", numberAttribute(format, "w", 9525))),
	};
}
