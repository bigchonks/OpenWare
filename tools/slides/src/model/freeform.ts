import { boundsAround } from "./bounds-around.ts";
import { curveBounds } from "./curve-bounds.ts";
import { fillMode } from "./custom-outline.ts";
import type { Frame } from "./object-frame.ts";
import type { OutlinePath, PathPoint } from "./outline-path.ts";
import { pathStretches } from "./path-stretches.ts";
import type { OutlinePart } from "./shape-outline.ts";
import { emuOf } from "./units.ts";
import { element, type XmlElement } from "./xml.ts";

/** The elements that draw the steps of a path. */
const STEPS = { M: "a:moveTo", L: "a:lnTo", C: "a:cubicBezTo", Z: "a:close" } as const;

/** How a shape of one path is painted. */
const SOLID = { isFilled: true, isStroked: true, brightness: 1 };

/** Where a point of the slide lies in a frame. */
type Placing = (point: PathPoint) => PathPoint;

/** The frame around a path that has points. */
export function pathFrame(path: OutlinePath): Frame {
	return boundsAround(pathStretches(path).map(({ points }) => curveBounds(points)));
}

/** The a:cxnLst that lets connectors join a path at each of its points, and the guides that keep them there as the shape is resized. */
function siteElements(points: readonly PathPoint[], width: number, height: number): XmlElement[] {
	const guide = (name: string, fmla: string) => element("a:gd", { name, fmla });
	const guides = points.flatMap(([x, y], index) => [
		guide(`connsiteX${index}`, `*/ ${x} w ${Math.max(width, 1)}`),
		guide(`connsiteY${index}`, `*/ ${y} h ${Math.max(height, 1)}`),
	]);
	const sites = points.map((_, index) =>
		element("a:cxn", { ang: 0 }, [
			element("a:pos", { x: `connsiteX${index}`, y: `connsiteY${index}` }),
		]),
	);
	return [
		element("a:gdLst", {}, guides),
		element("a:ahLst"),
		element("a:cxnLst", {}, sites),
		element("a:rect", { l: "l", t: "t", r: "r", b: "b" }),
	];
}

/** The a:path of a part of a shape, whose points `inFrame` gives in EMU. */
function pathElement(part: OutlinePart, size: Pick<Frame, "width" | "height">, inFrame: Placing) {
	const steps = part.path.map(({ command, points }) =>
		element(
			STEPS[command],
			{},
			points.map(inFrame).map(([x, y]) => element("a:pt", { x, y })),
		),
	);
	const attributes = {
		w: emuOf(size.width),
		h: emuOf(size.height),
		fill: fillMode(part),
		stroke: part.isStroked ? undefined : 0,
	};
	return element("a:path", attributes, steps);
}

/** The a:custGeom that draws the parts of a shape, back to front, in the frame around them. Connectors join it at each of `sites`. */
export function partsGeometry(
	parts: readonly OutlinePart[],
	frame: Frame,
	sites: readonly PathPoint[],
): XmlElement {
	const inFrame = ([x, y]: PathPoint): PathPoint => [emuOf(x - frame.left), emuOf(y - frame.top)];
	const [w, h] = [emuOf(frame.width), emuOf(frame.height)];
	const paths = parts.map((part) => pathElement(part, frame, inFrame));
	return element("a:custGeom", {}, [
		element("a:avLst"),
		...siteElements(sites.map(inFrame), w, h),
		element("a:pathLst", {}, paths),
	]);
}

/** The a:custGeom that draws one path of the slide in its frame. */
export function freeformGeometry(
	path: OutlinePath,
	frame: Frame,
	sites: readonly PathPoint[],
): XmlElement {
	return partsGeometry([{ ...SOLID, path }], frame, sites);
}
