import type { DrawnObject } from "./objects.ts";
import { emuOf } from "./units.ts";
import {
	childElements,
	element,
	findChild,
	replaceElement,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** Where an object lies, in points. */
export type Frame = Pick<DrawnObject, "left" | "top" | "width" | "height">;

/** Where a shape is drawn, and which ways a line in it runs back. */
export interface DrawnFrame extends Frame {
	readonly flipH: boolean;
	readonly flipV: boolean;
}

/** The a:off and a:ext that put an object in a frame. */
export function frameElements({ left, top, width, height }: Frame): XmlElement[] {
	return [
		element("a:off", { x: emuOf(left), y: emuOf(top) }),
		element("a:ext", { cx: emuOf(width), cy: emuOf(height) }),
	];
}

/** A shape's element with its own a:xfrm giving it another frame. One without an a:xfrm stays as it is. */
export function withFrame(shape: XmlElement, frame: Frame): XmlElement {
	const transform = findChild(shape, "p:spPr/a:xfrm");
	if (transform === undefined) return shape;
	const others = childElements(transform).filter(({ name }) => !["a:off", "a:ext"].includes(name));
	const moved = withChildren(transform, [...frameElements(frame), ...others]);
	return replaceElement(shape, transform, moved);
}
