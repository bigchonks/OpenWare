import type { GalleryShape } from "./shape-gallery.ts";
import { shapeProperties } from "./shape-properties.ts";
import { newTextBody } from "./text-body.ts";
import { textBoxElement } from "./text-box-element.ts";
import { element, type XmlElement } from "./xml.ts";

/** Where a shape is drawn on its page, in points, and which ways a line in it runs back. */
export interface DrawnFrame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	readonly flipH: boolean;
	readonly flipV: boolean;
}

/** The theme's colour that new shapes are drawn in. */
const COLOUR = "accent1";

/** How wide the outline of a text box is, in the units of drawings: half a point. */
const BOX_LINE = 6350;

function schemeColour(name: string, ...changes: readonly XmlElement[]): XmlElement {
	return element("a:schemeClr", { val: name }, changes);
}

/** A wps:style: the theme's line, and fill if any, in Accent 1, and its body font in the colour `text`. */
function shapeStyle(line: XmlElement, fill: number, text: string): XmlElement {
	return element("wps:style", {}, [
		line,
		element("a:fillRef", { idx: fill }, [schemeColour(COLOUR)]),
		element("a:effectRef", { idx: 0 }, [schemeColour(COLOUR)]),
		element("a:fontRef", { idx: "minor" }, [schemeColour(text)]),
	]);
}

/** Coloured Fill - Accent 1: filled, with a thin darker outline and light text. */
function solidStyle(): XmlElement {
	const darker = schemeColour(COLOUR, element("a:shade", { val: 15_000 }));
	return shapeStyle(element("a:lnRef", { idx: 2 }, [darker]), 1, "lt1");
}

/** A line, or a shape that is lines: no fill, and text in the document's own colour. */
function lineStyle(): XmlElement {
	return shapeStyle(element("a:lnRef", { idx: 1 }, [schemeColour(COLOUR)]), 0, "tx1");
}

function solidFill(colour: string): XmlElement {
	return element("a:solidFill", {}, [schemeColour(colour)]);
}

function shapeElement(geometry: XmlElement, isOpen: boolean): XmlElement {
	const style = isOpen ? lineStyle() : solidStyle();
	const body = newTextBody({ anchor: "middle" });
	return element("wps:wsp", {}, [element("wps:cNvSpPr"), geometry, style, body]);
}

/** What the wps:spPr of a line holds for its arrows. */
function arrowLook(arrows: GalleryShape["arrows"]): XmlElement[] {
	const ends = [
		...(arrows === "both" ? [element("a:headEnd", { type: "triangle" })] : []),
		...(arrows === "none" ? [] : [element("a:tailEnd", { type: "triangle" })]),
	];
	return ends.length === 0 ? [] : [element("a:ln", {}, ends)];
}

/** The wps:wsp of a new shape of the gallery, in the default style of its kind. */
export function drawnShape(shape: GalleryShape, frame: DrawnFrame): XmlElement {
	const geometry = { ...frame, preset: shape.preset };
	if (shape.isTextBox) {
		const line = element("a:ln", { w: BOX_LINE }, [solidFill("tx1")]);
		return textBoxElement({
			geometry: shapeProperties(geometry, [solidFill("bg1"), line]),
			paragraphs: [element("w:p")],
			body: newTextBody({}),
		});
	}
	if (shape.arrows === undefined) {
		return shapeElement(shapeProperties(geometry, []), shape.isOpen === true);
	}
	return element("wps:wsp", {}, [
		element("wps:cNvCnPr"),
		shapeProperties(geometry, arrowLook(shape.arrows)),
		lineStyle(),
		element("wps:bodyPr"),
	]);
}
