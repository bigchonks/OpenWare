import type { Drawing } from "./drawing.ts";
import { fillElement } from "./fill.ts";
import { GEOMETRY, lookOf, shownFill } from "./shape-look.ts";
import { graphicOf } from "./shape-text.ts";
import type { Theme } from "./theme.ts";
import { childElements, element, withChildren, type XmlElement } from "./xml.ts";

/** The units of a percent in a file. */
const PERCENT = 1000;

/** What makes a colour let through what is behind it. */
const OPACITIES: readonly string[] = ["a:alpha", "a:alphaMod", "a:alphaOff"];

/** The colour of the solid fill that an object shows, as an element of a drawing, or undefined for any other fill. */
export function solidColour(drawing: Drawing, theme: Theme): XmlElement | undefined {
	const fill = shownFill(graphicOf(drawing), theme);
	return fill?.name === "a:solidFill" ? childElements(fill)[0] : undefined;
}

/** A solid fill in a colour, with a transparency in percent. */
export function solidFill(colour: XmlElement, transparency: number): XmlElement {
	const changes = childElements(colour).filter(({ name }) => !OPACITIES.includes(name));
	const alpha = element("a:alpha", { val: Math.round((100 - transparency) * PERCENT) });
	const all = transparency === 0 ? changes : [...changes, alpha];
	return element("a:solidFill", {}, [withChildren(colour, all)]);
}

/** The element that draws a shape, with another fill of its own. */
export function filledShape(graphic: XmlElement, fill: XmlElement): XmlElement {
	const own = lookOf(graphic);
	if (own === undefined) return graphic;
	const before = fillElement(own);
	const parts = childElements(own).filter((each) => each !== before);
	const isGeometry = ({ name }: XmlElement) => GEOMETRY.includes(name);
	const look = withChildren(own, [
		...parts.filter(isGeometry),
		fill,
		...parts.filter((each) => !isGeometry(each)),
	]);
	return withChildren(
		graphic,
		childElements(graphic).map((each) => (each === own ? look : each)),
	);
}
