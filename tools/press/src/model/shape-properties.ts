import { drawingUnits } from "./floating-object.ts";
import { element, type XmlElement } from "./xml.ts";

interface ShapeGeometry {
	/** Its a:prstGeom's prst, such as rect. */
	readonly preset: string;
	/** Its size in points. */
	readonly width: number;
	readonly height: number;
	/** Whether it is mirrored left to right, and top to bottom. */
	readonly flipH?: boolean;
	readonly flipV?: boolean;
}

/** The wps:spPr of a shape that a preset geometry draws, with what fills and outlines it in `look`. */
export function shapeProperties(shape: ShapeGeometry, look: readonly XmlElement[]): XmlElement {
	const flips = { flipH: shape.flipH ? 1 : undefined, flipV: shape.flipV ? 1 : undefined };
	const size = { cx: drawingUnits(shape.width), cy: drawingUnits(shape.height) };
	return element("wps:spPr", {}, [
		element("a:xfrm", flips, [element("a:off", { x: 0, y: 0 }), element("a:ext", size)]),
		element("a:prstGeom", { prst: shape.preset }, [element("a:avLst")]),
		...look,
	]);
}
