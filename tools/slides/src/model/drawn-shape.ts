import type { NewIdentity } from "./add-object.ts";
import { withGlues } from "./glue.ts";
import type { GluedLine } from "./glued-line.ts";
import { type DrawnFrame, frameElements } from "./object-frame.ts";
import type { Preset } from "./preset-outline.ts";
import type { GalleryShape } from "./shape-gallery.ts";
import { filledStyle, schemeColour, shapeStyle } from "./shape-style.ts";
import { angleUnits } from "./turn-point.ts";
import { element, type XmlElement } from "./xml.ts";

interface NewObject {
	readonly identity: NewIdentity;
	readonly frame: DrawnFrame;
}

interface NewShape extends NewObject {
	readonly shape: GalleryShape;
}

/** A line or connector, as it runs between what its ends are glued to. */
interface NewLine extends NewShape {
	readonly line: GluedLine;
}

/** A shape with a geometry of its own. */
interface NewFreeform extends NewObject {
	/** Its a:custGeom. */
	readonly geometry: XmlElement;
	readonly isClosed: boolean;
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

function presetGeometry(preset: Preset): XmlElement {
	return element("a:prstGeom", { prst: preset }, [element("a:avLst")]);
}

/** The a:xfrm that puts an object in a frame turned by `rotation` degrees. */
function transformElement(frame: DrawnFrame, rotation = 0): XmlElement {
	const attributes = {
		rot: rotation === 0 ? undefined : angleUnits(rotation),
		flipH: frame.flipH ? 1 : undefined,
		flipV: frame.flipV ? 1 : undefined,
	};
	return element("a:xfrm", attributes, frameElements(frame));
}

/** What p:spPr holds: the frame, the preset geometry, and `more`. */
function properties({ shape, frame }: NewShape, ...more: readonly XmlElement[]): XmlElement {
	return element("p:spPr", {}, [transformElement(frame), presetGeometry(shape.preset), ...more]);
}

function identityElement(name: string, { identity }: NewObject, own: XmlElement): XmlElement {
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

/** The p:sp of a new shape with a geometry of its own. An open one has no fill. */
export function freeformElement(shape: NewFreeform): XmlElement {
	return element("p:sp", {}, [
		identityElement("p:nvSpPr", shape, element("p:cNvSpPr")),
		element("p:spPr", {}, [transformElement(shape.frame), shape.geometry]),
		shape.isClosed ? filledStyle(COLOUR) : lineStyle(),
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

/** A new line's or connector's p:cxnSp, with the arrows it is chosen with, glued to what it joins. */
export function lineElement({ line, ...shape }: NewLine): XmlElement {
	const { arrows = "none" } = shape.shape;
	const ends = [
		...(arrows === "both" ? [element("a:headEnd", { type: "triangle" })] : []),
		...(arrows === "none" ? [] : [element("a:tailEnd", { type: "triangle" })]),
	];
	const outline = ends.length === 0 ? [] : [element("a:ln", {}, ends)];
	const connector = element("p:cxnSp", {}, [
		identityElement("p:nvCxnSpPr", shape, element("p:cNvCxnSpPr")),
		element("p:spPr", {}, [
			transformElement(line.frame, line.rotation),
			presetGeometry(line.preset),
			...outline,
		]),
		lineStyle(),
	]);
	return withGlues(connector, line.glues);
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
