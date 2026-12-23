import { hexOf, rgbOf } from "./colour-maths.ts";
import type { DrawnFill, Gradient } from "./fill.ts";
import type { DrawnObject } from "./objects.ts";
import type { SlideDrawing } from "./presentation.ts";

export interface Point {
	readonly x: number;
	readonly y: number;
}

/** What paints a point: a colour as #RRGGBB, or null for a picture, which has no one colour. */
type Paint = string | null;

/** How far a radial gradient reaches, as a share of the frame it fills. */
const RADIAL_REACH = 0.71;
const PAPER = "#FFFFFF";

/** A point as an object that is turned sees it. */
function seenFrom({ left, top, width, height, rotation }: DrawnObject, { x, y }: Point): Point {
	const centre = { x: left + width / 2, y: top + height / 2 };
	const angle = (-rotation * Math.PI) / 180;
	const [across, down] = [x - centre.x, y - centre.y];
	return {
		x: centre.x + across * Math.cos(angle) - down * Math.sin(angle),
		y: centre.y + across * Math.sin(angle) + down * Math.cos(angle),
	};
}

/** Whether a point from 0 to 1 across and down an object's frame is inside it. Ovals follow their outline, other shapes their frame. */
function covers({ geometry }: DrawnObject, { x, y }: Point): boolean {
	if (geometry.preset === "ellipse") return Math.hypot(x - 0.5, y - 0.5) <= 0.5;
	return x >= 0 && x <= 1 && y >= 0 && y <= 1;
}

/** How far along a gradient a point of the frame it fills is, from 0 to 1. */
function placeAlong({ angle }: Gradient, { x, y }: Point): number {
	if (angle === null) return Math.hypot(x - 0.5, y - 0.5) / RADIAL_REACH;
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

/** What a fill paints at a point of its frame, or undefined where it lets through what is behind it. `background` is what the slide's background paints there. */
function paintOf(fill: DrawnFill, point: Point, background: Paint): Paint | undefined {
	const { kind, colour, gradient, image } = fill;
	if (kind === "background") return background;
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
	return object.image === null ? paintOf(object.fill, place, background) : null;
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
