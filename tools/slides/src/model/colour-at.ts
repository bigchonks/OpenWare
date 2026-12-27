import { hexOf, rgbOf } from "./colour-maths.ts";
import type { DrawnFill, Gradient } from "./fill.ts";
import { spreadReach } from "./gradient-span.ts";
import type { DrawnObject } from "./objects.ts";
import { patternColourAt } from "./pattern-fill.ts";
import type { SlideDrawing } from "./presentation.ts";
import { centreOf, type Point, turnPoint } from "./turn-point.ts";

/** What paints a point: a colour as #RRGGBB, or null for a picture, which has no one colour. */
type Paint = string | null;

const PAPER = "#FFFFFF";

/** A point as an object that is turned sees it. */
function seenFrom(object: DrawnObject, point: Point): Point {
	return turnPoint(point, centreOf(object), -object.rotation);
}

/** Whether a point from 0 to 1 across and down an object's frame is inside it. Ovals follow their outline, other shapes their frame. */
function covers({ geometry }: DrawnObject, { x, y }: Point): boolean {
	if (geometry.preset === "ellipse") return Math.hypot(x - 0.5, y - 0.5) <= 0.5;
	return x >= 0 && x <= 1 && y >= 0 && y <= 1;
}

/** How far from `focus` to the side beyond it a place is, along one direction. */
function shareToSide(place: number, focus: number): number {
	const side = place < focus ? 0 : 1;
	return side === focus ? 0 : (place - focus) / (side - focus);
}

/** How far along a gradient a point of the frame it fills is, from 0 to 1. */
function placeAlong({ angle, spread, focus }: Gradient, { x, y }: Point): number {
	if (angle === null && spread === "rectangle") {
		return Math.max(shareToSide(x, focus.x), shareToSide(y, focus.y));
	}
	if (angle === null) return Math.hypot(x - focus.x, y - focus.y) / spreadReach(focus);
	const turn = (angle * Math.PI) / 180;
	const [across, down] = [Math.cos(turn), Math.sin(turn)];
	const reach = Math.abs(across) + Math.abs(down);
	return 0.5 + ((x - 0.5) * across + (y - 0.5) * down) / reach;
}

function gradientColour(gradient: Gradient, point: Point): Paint | undefined {
	const place = placeAlong(gradient, point);
	const before = gradient.stops.findLast((stop) => stop.position <= place) ?? gradient.stops[0];
	const after = gradient.stops.find((stop) => stop.position >= place) ?? gradient.stops.at(-1);
	if (before === undefined || after === undefined) return undefined;
	const gap = after.position - before.position;
	const share = gap <= 0 ? 0 : (place - before.position) / gap;
	const [from, to] = [rgbOf(before.colour.hex), rgbOf(after.colour.hex)];
	const mix = (part: 0 | 1 | 2) => from[part] + (to[part] - from[part]) * share;
	return hexOf([mix(0), mix(1), mix(2)]);
}

/** What an object's fill paints at a point of its frame, or undefined where it lets through what is behind it. `background` is what the slide's background paints there. */
function paintOf(object: DrawnObject, point: Point, background: Paint): Paint | undefined {
	const { kind, colour, gradient, image, pattern } = object.fill;
	if (kind === "background") return background;
	if (pattern !== null) {
		return patternColourAt(pattern, point.x * object.width, point.y * object.height).hex;
	}
	if (image !== null) return null;
	if (gradient !== null) return gradientColour(gradient, point);
	return colour === null || colour.transparency === 100 ? undefined : colour.hex;
}

function objectPaint(object: DrawnObject, point: Point, background: Paint): Paint | undefined {
	if (object.hidden) return undefined;
	const seen = seenFrom(object, point);
	const inside = frontmostPaint(object.children, seen, background);
	if (inside !== undefined) return inside;
	const place = {
		x: (seen.x - object.left) / object.width,
		y: (seen.y - object.top) / object.height,
	};
	if (!covers(object, place)) return undefined;
	return object.image === null ? paintOf(object, place, background) : null;
}

function frontmostPaint(
	objects: readonly DrawnObject[],
	point: Point,
	background: Paint,
): Paint | undefined {
	for (const object of objects.toReversed()) {
		const paint = objectPaint(object, point, background);
		if (paint !== undefined) return paint;
	}
	return undefined;
}

/** The colour of a slide's background. */
function backgroundPaint({ colour, gradient, image }: DrawnFill): Paint {
	if (image !== null) return null;
	return colour?.hex ?? gradient?.stops[0]?.colour.hex ?? PAPER;
}

/** The colour drawn at a point of a slide, in points from its corner: that of the frontmost object there, or of the background. Gives null on a picture. */
export function colourAt(slide: Omit<SlideDrawing, "master">, point: Point): Paint {
	const background = backgroundPaint(slide.background);
	const paint = frontmostPaint([...slide.behind, ...slide.objects], point, background);
	return paint === undefined ? background : paint;
}
