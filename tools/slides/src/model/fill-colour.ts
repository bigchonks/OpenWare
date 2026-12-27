import type { DrawnFill } from "./fill.ts";
import { gradientBase } from "./gradient-variations.ts";
import { schemeColour } from "./shape-style.ts";
import { childElements, findChild, type XmlElement } from "./xml.ts";

/** The colour of a shape that has none, such as one filled with a picture. */
const USUAL = "accent1";

/** What gives the colour of each kind of fill that has one, by its element's name. */
const COLOURS: Readonly<Record<string, (fill: XmlElement) => XmlElement | undefined>> = {
	"a:solidFill": (fill) => childElements(fill)[0],
	"a:gradFill": gradientBase,
	"a:pattFill": (fill) => childElements(findChild(fill, "a:fgClr"))[0],
};

/** The element of the colour that a fill is of, which its gradients and patterns are made from: Accent 1 for one of no colour. */
export function fillColour({ source }: DrawnFill): XmlElement {
	const colour = source === null ? undefined : COLOURS[source.name]?.(source);
	return colour ?? schemeColour(USUAL);
}
