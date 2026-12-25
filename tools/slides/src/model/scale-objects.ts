import { transformOf } from "./read-transform.ts";
import { withTableFilling } from "./table-element.ts";
import {
	childElements,
	element,
	findChild,
	numberAttribute,
	replaceElement,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** Where an object lies and how large it is, in EMU, before it is turned. */
export interface Box {
	readonly x: number;
	readonly y: number;
	readonly cx: number;
	readonly cy: number;
}

/** How a page's objects are laid out anew: scaled from its top left corner, then moved, in EMU. */
export interface Scaling {
	readonly across: number;
	readonly down: number;
	readonly left: number;
	readonly top: number;
}

/** The elements of a shape tree that are objects, each with one transform of its own at most. */
const OBJECTS: ReadonlySet<string> = new Set([
	"p:sp",
	"p:grpSp",
	"p:pic",
	"p:cxnSp",
	"p:graphicFrame",
	"p:contentPart",
]);

/** The elements that offer an object in several versions. */
const ALTERNATIVES: ReadonlySet<string> = new Set([
	"mc:AlternateContent",
	"mc:Choice",
	"mc:Fallback",
]);

const UNITS_PER_QUARTER = 90 * 60_000;

function boxOf(transform: XmlElement): Box {
	const [offset, extent] = [findChild(transform, "a:off"), findChild(transform, "a:ext")];
	return {
		x: numberAttribute(offset, "x", 0),
		y: numberAttribute(offset, "y", 0),
		cx: numberAttribute(extent, "cx", 0),
		cy: numberAttribute(extent, "cy", 0),
	};
}

/** A transform with another box. What groups say of the coordinates inside them stays, so that these are scaled with them. */
function withBox(transform: XmlElement, box: Box): XmlElement {
	const [x, y, cx, cy] = [box.x, box.y, box.cx, box.cy].map(Math.round);
	const children = childElements(transform).map((child) => {
		if (child.name === "a:off") return element("a:off", { x, y });
		return child.name === "a:ext" ? element("a:ext", { cx, cy }) : child;
	});
	return withChildren(transform, children);
}

/** Whether an object lies on its side, so that its own width runs down the page. */
function isOnItsSide(transform: XmlElement): boolean {
	return Math.round(numberAttribute(transform, "rot", 0) / UNITS_PER_QUARTER) % 2 !== 0;
}

/** How many times wider and higher an object becomes, by its own sides. A picture keeps its shape. */
function sidesOf(
	object: XmlElement,
	transform: XmlElement,
	{ across, down }: Scaling,
): readonly [number, number] {
	if (object.name === "p:pic") {
		const scale = Math.min(across, down);
		return [scale, scale];
	}
	return isOnItsSide(transform) ? [down, across] : [across, down];
}

/** The box of an object on a page laid out anew: its centre keeps its place on the page. */
function scaledBox(object: XmlElement, transform: XmlElement, scaling: Scaling): Box {
	const { x, y, cx, cy } = boxOf(transform);
	const [wider, higher] = sidesOf(object, transform, scaling);
	const [width, height] = [cx * wider, cy * higher];
	return {
		x: scaling.left + (x + cx / 2) * scaling.across - width / 2,
		y: scaling.top + (y + cy / 2) * scaling.down - height / 2,
		cx: width,
		cy: height,
	};
}

/** An object with its own transform changed to the box that `place` gives. One without a transform follows its layout, and stays as it is. */
function withPlace(
	object: XmlElement,
	place: (object: XmlElement, transform: XmlElement) => Box,
): XmlElement {
	const transform = transformOf([object]) ?? findChild(object, "p14:xfrm");
	if (transform === undefined) return object;
	const placed = withBox(transform, place(object, transform));
	return withTableFilling(replaceElement(object, transform, placed), object);
}

/** A shape tree, or an element that offers versions of an object, with each of its objects changed. */
function withObjects(parent: XmlElement, change: (object: XmlElement) => XmlElement): XmlElement {
	const children = childElements(parent).map((child) => {
		if (ALTERNATIVES.has(child.name)) return withObjects(child, change);
		return OBJECTS.has(child.name) ? change(child) : child;
	});
	return withChildren(parent, children);
}

/**
 * The root element of a slide, layout, master or notes page with its objects laid out anew.
 * `ownPlace` may give an object a box of its own instead.
 */
export function withScaledObjects(
	root: XmlElement,
	scaling: Scaling,
	ownPlace: (object: XmlElement) => Box | undefined = () => undefined,
): XmlElement {
	const tree = findChild(root, "p:cSld/p:spTree");
	if (tree === undefined) return root;
	const scaled = withObjects(tree, (object) =>
		withPlace(object, (each, transform) => ownPlace(each) ?? scaledBox(each, transform, scaling)),
	);
	return replaceElement(root, tree, scaled);
}
