import type { NewIdentity } from "./add-object.ts";
import { type Frame, frameElements } from "./object-frame.ts";
import type { GalleryShape } from "./shape-gallery.ts";
import { filledStyle, schemeColour, shapeStyle } from "./shape-style.ts";
import { element, type XmlElement } from "./xml.ts";

/** Where a shape is drawn, and which ways a line in it runs back. */
export interface DrawnFrame extends Frame {
	readonly flipH: boolean;
	readonly flipV: boolean;
}

interface NewShape {
	readonly identity: NewIdentity;
	readonly shape: GalleryShape;
	readonly frame: DrawnFrame;
}

/** The theme's colour that new shapes are drawn in. */
const COLOUR = "accent1";

/** A line, or a shape that is lines: no fill, and text in the slide's own colour. */
function lineStyle(): XmlElement {
	const colour = schemeColour(COLOUR);
	return shapeStyle({
		line: { index: 1, colour },
		fill: { index: 0, colour },
		effect: { index: 0, colour },
		text: schemeColour("tx1"),
	});
}

/** What p:spPr holds: the frame, the preset geometry, and `more`. */
function properties({ shape, frame }: NewShape, ...more: readonly XmlElement[]): XmlElement {
	const flips = { flipH: frame.flipH ? 1 : undefined, flipV: frame.flipV ? 1 : undefined };
	return element("p:spPr", {}, [
		element("a:xfrm", flips, frameElements(frame)),
		element("a:prstGeom", { prst: shape.preset }, [element("a:avLst")]),
		...more,
	]);
}

function identityElement(name: string, { identity }: NewShape, own: XmlElement): XmlElement {
	return element(name, {}, [element("p:cNvPr", { ...identity }), own, element("p:nvPr")]);
}

/** A p:txBody with one empty paragraph. */
function emptyText(body: XmlElement, align?: string): XmlElement {
	return element("p:txBody", {}, [
		body,
		element("a:lstStyle"),
		element("a:p", {}, [
			...(align === undefined ? [] : [element("a:pPr", { algn: align })]),
			element("a:endParaRPr", { lang: "en-US" }),
		]),
	]);
}

/** A new shape's p:sp, in the default shape style. */
export function shapeElement(shape: NewShape): XmlElement {
	return element("p:sp", {}, [
		identityElement("p:nvSpPr", shape, element("p:cNvSpPr")),
		properties(shape),
		shape.shape.isOpen ? lineStyle() : filledStyle(COLOUR),
		emptyText(element("a:bodyPr", { rtlCol: 0, anchor: "ctr" }), "ctr"),
	]);
}

/** A new text box's p:sp, as high as its text. Its lines wrap at its width, or it is as wide as they are. */
export function textBoxElement(shape: NewShape, wraps: boolean): XmlElement {
	const body = { wrap: wraps ? "square" : "none", rtlCol: 0 };
	return element("p:sp", {}, [
		identityElement("p:nvSpPr", shape, element("p:cNvSpPr", { txBox: 1 })),
		properties(shape, element("a:noFill")),
		emptyText(element("a:bodyPr", body, [element("a:spAutoFit")])),
	]);
}

/** A new line's or connector's p:cxnSp, with the arrows it is chosen with. */
export function lineElement(shape: NewShape): XmlElement {
	const { arrows = "none" } = shape.shape;
	const ends = [
		...(arrows === "both" ? [element("a:headEnd", { type: "triangle" })] : []),
		...(arrows === "none" ? [] : [element("a:tailEnd", { type: "triangle" })]),
	];
	const outline = ends.length === 0 ? [] : [element("a:ln", {}, ends)];
	return element("p:cxnSp", {}, [
		identityElement("p:nvCxnSpPr", shape, element("p:cNvCxnSpPr")),
		properties(shape, ...outline),
		lineStyle(),
	]);
}

/** The p:blipFill of a picture that shows the image of an a:blip in all of its frame, or what a crop leaves of it. */
export function pictureFill(blip: XmlElement, crop?: XmlElement): XmlElement {
	return element("p:blipFill", {}, [
		blip,
		...(crop === undefined ? [] : [crop]),
		element("a:stretch", {}, [element("a:fillRect")]),
	]);
}

/** A new picture's p:pic, showing all of the image of an a:blip. */
export function pictureElement(shape: NewShape, blip: XmlElement): XmlElement {
	const locks = element("a:picLocks", { noChangeAspect: 1 });
	return element("p:pic", {}, [
		identityElement("p:nvPicPr", shape, element("p:cNvPicPr", {}, [locks])),
		pictureFill(blip),
		properties(shape),
	]);
}
