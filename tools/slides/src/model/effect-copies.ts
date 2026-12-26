import { joined, type Matrix, moved, scaledAbout, turned } from "./matrix.ts";
import type { Reflection, Shadow } from "./visual-effects.ts";

interface Size {
	readonly width: number;
	readonly height: number;
}

/** Where an effect draws an object again: what takes a point of the object, from the top left of its frame, to its place in the copy. */
type CopyOf<Effect> = (size: Size, effect: Effect, turn: number) => Matrix;

/** How a reflection fades out, from the lower edge of what it reflects up. */
export interface Fade {
	/** How far the object is turned beside the fade, in degrees. */
	readonly turn: number;
	/** How far the edge lies below the object's middle, and how far up from it the fade ends, in points. */
	readonly edge: number;
	readonly length: number;
}

const RADIANS = Math.PI / 180;

/** The frame that holds an object once it is turned about its middle. */
function turnedSize({ width, height }: Size, turn: number): Size {
	const [cosine, sine] = [Math.abs(Math.cos(turn * RADIANS)), Math.abs(Math.sin(turn * RADIANS))];
	return { width: width * cosine + height * sine, height: width * sine + height * cosine };
}

/** Does `change` as it is meant for the slide to an object that is turned there: turns it, changes it, and turns it back. */
function onSlide({ width, height }: Size, turn: number, change: Matrix): Matrix {
	const [x, y] = [width / 2, height / 2];
	return joined(joined(turned(turn, x, y), change), turned(-turn, x, y));
}

/** Where a point of a frame lies across and down it, as shares, by its name in algn: a letter for each side it is at. */
function anchorShares(anchor: string): readonly [across: number, down: number] {
	const share = (start: string, end: string) => {
		if (anchor.includes(end)) return 1;
		return anchor.includes(start) ? 0 : 0.5;
	};
	return anchor === "ctr" ? [0.5, 0.5] : [share("l", "r"), share("t", "b")];
}

/** How far a shadow lies to the right and below. `turn` is how far what it is drawn in is turned. */
export function shadowOffset(
	{ angle, distance, turns }: Shadow,
	turn: number,
): readonly [across: number, down: number] {
	const direction = (turns ? angle : angle - turn) * RADIANS;
	return [distance * Math.cos(direction), distance * Math.sin(direction)];
}

/** Where a shadow lies of an object that is turned on the slide by `turn` degrees. */
export const shadowMatrix: CopyOf<Shadow> = (size, shadow, turn) => {
	const own = shadow.turns ? 0 : turn;
	const frame = turnedSize(size, own);
	const [across, down] = anchorShares(shadow.anchor);
	const x = size.width / 2 + (across - 0.5) * frame.width;
	const y = size.height / 2 + (down - 0.5) * frame.height;
	const [right, below] = shadowOffset(shadow, 0);
	const leaning: Matrix = [
		shadow.scaleX,
		Math.tan(shadow.skewY * RADIANS),
		Math.tan(shadow.skewX * RADIANS),
		shadow.scaleY,
		0,
		0,
	];
	const change = joined(joined(moved(-x, -y), leaning), moved(x + right, y + below));
	return onSlide(size, own, change);
};

/** Where the reflection lies of an object that is turned on the slide by `turn` degrees. */
export const reflectionMatrix: CopyOf<Reflection> = (size, reflection, turn) => {
	const own = reflection.turns ? 0 : turn;
	const lowest = (size.height + turnedSize(size, own).height) / 2;
	const mirror = scaledAbout(1, -1, 0, lowest + reflection.distance / 2);
	return onSlide(size, own, mirror);
};

/** How the reflection fades of an object that is turned on the slide by `turn` degrees. */
export function reflectionFade(size: Size, reflection: Reflection, turn: number): Fade {
	const own = reflection.turns ? 0 : turn;
	const { height } = turnedSize(size, own);
	return { turn: own, edge: height / 2, length: height * reflection.share };
}
