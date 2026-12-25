import type { GalleryShape } from "./shape-gallery.ts";
import { shapeProperties } from "./shape-properties.ts";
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

/** The wps:bodyPr of a shape's text, in the middle of the shape or at its top. */
function textBody(anchor: "ctr" | "t"): XmlElement {
	const insets = { lIns: 91_440, tIns: 45_720, rIns: 91_440, bIns: 45_720 };
	const body = { rot: 0, vert: "horz", wrap: "square", ...insets, anchor, anchorCtr: 0 };
	return element("wps:bodyPr", body, [element("a:noAutofit")]);
}

function shapeElement(geometry: XmlElement, isOpen: boolean): XmlElement {
	const style = isOpen ? lineStyle() : solidStyle();
	return element("wps:wsp", {}, [element("wps:cNvSpPr"), geometry, style, textBody("ctr")]);
}

/** A text box with one empty paragraph. */
function textBoxElement(geometry: XmlElement): XmlElement {
	return element("wps:wsp", {}, [
		element("wps:cNvSpPr", { txBox: 1 }),
		geometry,
		element("wps:txbx", {}, [element("w:txbxContent", {}, [element("w:p")])]),
		textBody("t"),
	]);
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
		return textBoxElement(shapeProperties(geometry, [solidFill("bg1"), line]));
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
