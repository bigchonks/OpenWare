import type { Moment } from "../../../shared/mask-outlines.ts";
import { type Drawing, type Piece, type PieceLook, piece, type SheetPart } from "./piece.ts";
import { rectanglePath } from "./rectangle-path.ts";

/** How far the eye is from the screen, in widths of the slide. */
const EYE = 1.6;

/** A transform seen in perspective. */
function seen({ width }: Moment, transform: string): string {
	return `perspective(${width * EYE}px) ${transform}`;
}

/** The backgrounds of the slides, which stay where they are and fade while the contents move. */
function backdrop({ share }: Moment): Piece[] {
	return [piece("before", {}, "background"), piece("after", { opacity: share }, "background")];
}

/** Turns by an angle about the axis that a slide coming from the side in `from` turns about. */
function turn({ from }: Moment, degrees: number): string {
	return from.x === 0 ? `rotateX(${-from.y * degrees}deg)` : `rotateY(${from.x * degrees}deg)`;
}

/** The slides on two sides of a cube that turns: seen from outside, or with `isInside` from its middle. */
function cube(moment: Moment, part: SheetPart, isInside: boolean): Piece[] {
	const { from, share, width, height } = moment;
	const depth = ((from.x === 0 ? height : width) / 2) * (isInside ? -1 : 1);
	const quarter = isInside ? -90 : 90;
	const side = (degrees: number): PieceLook => ({
		transform: seen(
			moment,
			`translateZ(${-depth}px) ${turn(moment, degrees)} translateZ(${depth}px)`,
		),
		light: 1 - Math.abs(degrees) / 180,
		isOneSided: true,
	});
	return [
		piece("before", side(-quarter * share), part),
		piece("after", side(quarter * (1 - share)), part),
	];
}

/** The slides on the two faces of a card that turns over. */
function flip(moment: Moment): Piece[] {
	const way = moment.options.has("Right") ? 1 : -1;
	const back = Math.sin(moment.share * Math.PI) * moment.width * 0.3;
	const face = (degrees: number): PieceLook => ({
		transform: seen(moment, `translateZ(${-back}px) rotateY(${way * degrees}deg)`),
		isOneSided: true,
	});
	return [
		piece("before", face(180 * moment.share)),
		piece("after", face(180 * moment.share - 180)),
	];
}

/** The slides change places, one passing in front of the other. */
function change(moment: Moment): Piece[] {
	const { share, width, options } = moment;
	const way = options.has("Right") ? 1 : -1;
	const aside = Math.sin(share * Math.PI) * width * 0.55 * way;
	const card = (side: number, depth: number): PieceLook => ({
		transform: seen(
			moment,
			`translate3d(${side * aside}px, 0, ${-depth * width}px) rotateY(${-side * way * 25 * Math.sin(share * Math.PI)}deg)`,
		),
		layer: depth < 0.5 ? 1 : 0,
		opacity: Math.min(1, 4 * (1 - depth)),
	});
	return [piece("before", card(1, share)), piece("after", card(-1, 1 - share))];
}

/** The slides pass by in a row, further away while they move. `tilt` is how far they turn, in degrees. */
function row(moment: Moment, part: SheetPart, tilt: number): Piece[] {
	const { share, width, from } = moment;
	const away = Math.sin(share * Math.PI);
	const place = (offset: number): PieceLook => ({
		transform: seen(
			moment,
			`translate3d(${offset * from.x * width * 1.15}px, 0, ${-away * width * 0.3}px) rotateY(${-away * tilt * from.x}deg)`,
		),
	});
	return [piece("before", place(-share), part), piece("after", place(1 - share), part)];
}

/** The contents ride on a wheel whose hub is below the slide. */
function ferris({ share, from }: Moment): Piece[] {
	const seat = (degrees: number): PieceLook => ({
		transform: `rotate(${degrees * from.x}deg)`,
		origin: "50% 250%",
	});
	return [
		piece("before", seat(-45 * share), "content"),
		piece("after", seat(45 * (1 - share)), "content"),
	];
}

/** The half of the slide on one side of a line down its middle, or of a line across it. */
function halfPath({ width, height }: Moment, isVertical: boolean, isFirst: boolean): string {
	if (isVertical) {
		return rectanglePath({ left: isFirst ? 0 : width / 2, top: 0, width: width / 2, height });
	}
	return rectanglePath({ left: 0, top: isFirst ? 0 : height / 2, width, height: height / 2 });
}

/** The halves of the slide before open like doors, and the slide after comes through them. */
function doors(moment: Moment): Piece[] {
	const { share, options } = moment;
	const isVertical = options.has("Vertical");
	const [axis, way] = isVertical ? ["rotateY", 1] : ["rotateX", -1];
	const door = (isFirst: boolean, origin: string, side: number): PieceLook => ({
		path: halfPath(moment, isVertical, isFirst),
		transform: seen(moment, `${axis}(${side * way * 100 * share}deg)`),
		origin,
		light: 1 - share * 0.5,
		isOneSided: true,
	});
	return [
		piece("after", { transform: `scale(${0.5 + share / 2})`, opacity: share }),
		piece("before", door(true, "0 0", 1)),
		piece("before", door(false, "100% 100%", -1)),
	];
}

/** The content of one slide swings away like a window, and that of the other swings in. */
function casement(moment: Moment): Piece[] {
	const { share, options } = moment;
	const isVertical = options.has("Vertical");
	const [axis, way] = isVertical ? ["rotateY", 1] : ["rotateX", -1];
	const swung = (degrees: number, origin: string): PieceLook => ({
		transform: seen(moment, `${axis}(${way * degrees}deg)`),
		origin,
		isOneSided: true,
	});
	const [outgoing, incoming] = [Math.min(1, share * 2), Math.max(0, share * 2 - 1)];
	return [
		piece("before", swung(90 * outgoing, "0 0"), "content"),
		piece("after", swung(-90 * (1 - incoming), "100% 100%"), "content"),
	];
}

/** One slide comes up to the eye and past it while the other follows from far away, or the other way round. */
function zoom({ share, options }: Moment, part: SheetPart, reach = share): Piece[] {
	const isOut = options.has("Out") || options.has("Out with Bounce");
	const [near, far] = isOut ? [0.3, 2.2] : [2.2, 0.3];
	return [
		piece("before", { transform: `scale(${1 + (near - 1) * share})`, opacity: 1 - share }, part),
		piece("after", { transform: `scale(${far + (1 - far) * reach})`, opacity: share }, part),
	];
}

/** Goes a little too far at the end, and back. */
function bouncing({ share, options }: Moment): number {
	const isBouncing = options.has("In with Bounce") || options.has("Out with Bounce");
	return isBouncing ? share + Math.sin(share * Math.PI) * share * 0.4 : share;
}

/** Draws the contents over the backgrounds, which stay. */
function overBackdrop(contents: Drawing): Drawing {
	return (moment) => [...backdrop(moment), ...contents(moment)];
}

const DRAWINGS: Readonly<Record<string, Drawing>> = {
	Cube: (moment) => cube(moment, "slide", false),
	Box: (moment) => cube(moment, "slide", true),
	Rotate: overBackdrop((moment) => cube(moment, "content", false)),
	Orbit: overBackdrop((moment) => cube(moment, "content", true)),
	Flip: flip,
	Switch: change,
	Gallery: (moment) => row(moment, "slide", 35),
	Conveyor: overBackdrop((moment) => row(moment, "content", 0)),
	"Ferris Wheel": overBackdrop(ferris),
	Doors: doors,
	Window: overBackdrop(casement),
	Zoom: (moment) => zoom(moment, "slide"),
	"Fly Through": overBackdrop((moment) => zoom(moment, "content", bouncing(moment))),
};

/** Draws the transition named `name` if it is one that turns or moves slides in space. */
export function turnedDrawing(name: string): Drawing | undefined {
	return DRAWINGS[name];
}
