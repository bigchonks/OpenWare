import { type Point, withinTurn } from "./turn-point.ts";
import { pointsOf } from "./units.ts";
import { booleanAttribute, findChild, numberAttribute, type XmlElement } from "./xml.ts";

export interface Frame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** How an object is turned and flipped as it is drawn. */
export interface Turn {
	readonly rotation: number;
	readonly flipH: boolean;
	readonly flipV: boolean;
	/** Whether the groups holding it mirror it, so that its file's angle turns it the other way. */
	readonly isMirrored: boolean;
	/** How many times larger than in its file the groups holding it draw it, below 0 where they mirror it. */
	readonly groupScale: Point;
}

/** How a group's own coordinates lie on the slide: scaled, then moved, in points. A scale below 0 mirrors them, as in a flipped group. */
export interface Mapping {
	readonly scaleX: number;
	readonly scaleY: number;
	readonly left: number;
	readonly top: number;
}

/** The coordinates of the slide itself. */
export const ON_SLIDE: Mapping = { scaleX: 1, scaleY: 1, left: 0, top: 0 };

/** The element holding a shape's frame, fill and geometry. */
export function propertiesOf(shape: XmlElement | undefined): XmlElement | undefined {
	return findChild(shape, shape?.name === "p:grpSp" ? "p:grpSpPr" : "p:spPr");
}

/** An object's a:xfrm: its own, or the one of the first placeholder it follows that has one. */
export function transformOf(followed: readonly XmlElement[]): XmlElement | undefined {
	for (const shape of followed) {
		const transform = findChild(propertiesOf(shape), "a:xfrm") ?? findChild(shape, "p:xfrm");
		if (transform !== undefined) return transform;
	}
	return undefined;
}

/** The frame that a transform gives, in points where `mapping` lays its coordinates. */
export function readFrame(transform: XmlElement | undefined, mapping: Mapping): Frame {
	const [offset, extent] = [findChild(transform, "a:off"), findChild(transform, "a:ext")];
	const x = mapping.left + pointsOf(numberAttribute(offset, "x", 0)) * mapping.scaleX;
	const y = mapping.top + pointsOf(numberAttribute(offset, "y", 0)) * mapping.scaleY;
	const across = pointsOf(numberAttribute(extent, "cx", 0)) * mapping.scaleX;
	const down = pointsOf(numberAttribute(extent, "cy", 0)) * mapping.scaleY;
	return {
		left: Math.min(x, x + across),
		top: Math.min(y, y + down),
		width: Math.abs(across),
		height: Math.abs(down),
	};
}

/** How an object is turned and flipped as it is drawn, in groups that may mirror it. */
export function readTurn(transform: XmlElement | undefined, { scaleX, scaleY }: Mapping): Turn {
	const degrees = numberAttribute(transform, "rot", 0) / 60_000;
	const [mirrorsAcross, mirrorsDown] = [scaleX < 0, scaleY < 0];
	const isMirrored = mirrorsAcross !== mirrorsDown;
	return {
		rotation: withinTurn(isMirrored ? -degrees : degrees),
		flipH: (booleanAttribute(transform, "flipH") ?? false) !== mirrorsAcross,
		flipV: (booleanAttribute(transform, "flipV") ?? false) !== mirrorsDown,
		isMirrored,
		groupScale: { x: scaleX, y: scaleY },
	};
}

/** How the coordinates of the objects inside a group lie on the slide. */
export function childMapping(
	transform: XmlElement | undefined,
	frame: Frame,
	{ flipH, flipV }: Pick<Turn, "flipH" | "flipV">,
): Mapping {
	const [offset, extent] = [findChild(transform, "a:chOff"), findChild(transform, "a:chExt")];
	const width = pointsOf(numberAttribute(extent, "cx", 0));
	const height = pointsOf(numberAttribute(extent, "cy", 0));
	const scaleX = (width === 0 ? 1 : frame.width / width) * (flipH ? -1 : 1);
	const scaleY = (height === 0 ? 1 : frame.height / height) * (flipV ? -1 : 1);
	const startX = flipH ? frame.left + frame.width : frame.left;
	const startY = flipV ? frame.top + frame.height : frame.top;
	return {
		scaleX,
		scaleY,
		left: startX - pointsOf(numberAttribute(offset, "x", 0)) * scaleX,
		top: startY - pointsOf(numberAttribute(offset, "y", 0)) * scaleY,
	};
}
