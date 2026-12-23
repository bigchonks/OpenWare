import { mapPath, type OutlinePath, type PathPoint, Pen } from "./outline-path.ts";

/** A part of a shape: its path, and how it is painted. */
export interface OutlinePart {
	readonly path: OutlinePath;
	readonly isFilled: boolean;
	readonly isStroked: boolean;
	/** How bright its fill is beside the shape's own, which is 1, as the shaded side of a cube is. */
	readonly brightness: number;
}

/** What a preset shape is drawn in: its size in points, and its adjustments. */
export interface ShapeBox {
	readonly w: number;
	readonly h: number;
	/** Its shorter side, which many adjustments are a share of. */
	readonly s: number;
	/** An adjustment that is a share, held from 0 to `most`. */
	share(name: string, usual: number, most?: number): number;
	/** An adjustment that is a share of either sign. */
	offset(name: string, usual: number): number;
	/** An adjustment that is an angle, in degrees clockwise from the right. */
	angle(name: string, usual: number): number;
}

/** Draws a preset shape, its parts back to front. */
export type ShapeDrawing = (box: ShapeBox) => readonly OutlinePart[];

/** How bright the shaded parts of shapes are. */
export const SHADES = { darker: 0.6, dark: 0.8, light: 1.2, lighter: 1.4 } as const;

/** A part that is filled and outlined. */
export function whole(pen: Pen): OutlinePart {
	return { path: pen.path(), isFilled: true, isStroked: true, brightness: 1 };
}

/** A part that is filled alone. */
export function filled(pen: Pen, brightness = 1): OutlinePart {
	return { path: pen.path(), isFilled: true, isStroked: false, brightness };
}

/** A part that is outlined alone. */
export function stroked(pen: Pen): OutlinePart {
	return { path: pen.path(), isFilled: false, isStroked: true, brightness: 1 };
}

/** A shape that is one polygon. */
export function polygonShape(points: (box: ShapeBox) => readonly PathPoint[]): ShapeDrawing {
	return (box) => [whole(new Pen().polygon(points(box)))];
}

/** A shape that is one polygon, its points on a grid of `across` by `down` units over its frame. */
export function gridShape(
	points: readonly PathPoint[],
	across: number,
	down = across,
): ShapeDrawing {
	return ({ w, h }) => [whole(new Pen(w / across, h / down).polygon(points))];
}

function moveParts(
	parts: readonly OutlinePart[],
	move: (point: PathPoint) => PathPoint,
): OutlinePart[] {
	return parts.map((part) => ({ ...part, path: mapPath(part.path, move) }));
}

/** A shape turned left to right. */
export function mirrored(draw: ShapeDrawing): ShapeDrawing {
	return (box) => moveParts(draw(box), ([x, y]) => [box.w - x, y]);
}

/** A shape turned top to bottom. */
export function upended(draw: ShapeDrawing): ShapeDrawing {
	return (box) => moveParts(draw(box), ([x, y]) => [x, box.h - y]);
}

/** A shape with across and down exchanged: what points right points down. */
export function transposed(draw: ShapeDrawing): ShapeDrawing {
	return (box) => moveParts(draw({ ...box, w: box.h, h: box.w }), ([x, y]) => [y, x]);
}

/** The angle at which an ellipse's own equation gives the point seen from its centre at `degrees`. */
export function ellipseAngle(degrees: number, across: number, down: number): number {
	const radians = (degrees * Math.PI) / 180;
	const angle = Math.atan2(across * Math.sin(radians), down * Math.cos(radians));
	return (angle * 180) / Math.PI;
}

/** The turn clockwise from one angle to another, over 0 and up to 360 degrees. */
export function turnBetween(from: number, to: number): number {
	const turn = (((to - from) % 360) + 360) % 360;
	return turn === 0 ? 360 : turn;
}

/** The point of an ellipse about a centre at an angle of its own equation. */
export function ellipsePoint(
	[x, y]: PathPoint,
	[across, down]: PathPoint,
	degrees: number,
): PathPoint {
	const radians = (degrees * Math.PI) / 180;
	return [x + across * Math.cos(radians), y + down * Math.sin(radians)];
}
