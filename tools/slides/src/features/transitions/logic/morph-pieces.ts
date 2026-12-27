import type { Moment } from "../../../shared/mask-outlines.ts";
import { type Piece, type PieceLook, piece } from "./piece.ts";

/** An object as a morph sees it. Lengths are in points. */
interface Placed {
	readonly name: string;
	readonly kind: string;
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	readonly rotation: number;
}

/** The most objects that a morph moves by themselves, each of which is a layer of its own. */
const MOST_OBJECTS = 60;

function middleOf({ left, top, width, height }: Placed): { x: number; y: number } {
	return { x: left + width / 2, y: top + height / 2 };
}

/** The ratio of two lengths, or 1 where one is 0, as a line's height is. */
function ratio(length: number, own: number): number {
	return length === 0 || own === 0 ? 1 : length / own;
}

/** Draws an object `share` of the way from its own place to that of another one, `scale` pixels per point. */
function towards(own: Placed, other: Placed, share: number, scale: number): PieceLook {
	const [start, end] = [middleOf(own), middleOf(other)];
	const between = (from: number, to: number) => from + (to - from) * share;
	const [x, y] = [between(0, end.x - start.x) * scale, between(0, end.y - start.y) * scale];
	const across = between(1, ratio(other.width, own.width));
	const down = between(1, ratio(other.height, own.height));
	const turned = between(own.rotation, other.rotation);
	return {
		transform: `translate(${x}px, ${y}px) rotate(${turned}deg) scale(${across}, ${down}) rotate(${-own.rotation}deg)`,
		origin: `${start.x * scale}px ${start.y * scale}px`,
	};
}

/** Finds for each object after the one before that it was: of the same name and kind. */
function matchObjects(
	before: readonly Placed[],
	after: readonly Placed[],
): ReadonlyMap<Placed, Placed> {
	const left = new Set(before);
	const matches = new Map<Placed, Placed>();
	for (const object of after) {
		const match = [...left].find(({ name, kind }) => name === object.name && kind === object.kind);
		if (match === undefined) continue;
		left.delete(match);
		matches.set(object, match);
	}
	return matches;
}

/** Draws a morph: objects that both slides have go to their new places, and all others fade. `scale` is in pixels per point. */
export function morphPieces(
	{ share }: Moment,
	before: readonly Placed[],
	after: readonly Placed[],
	scale: number,
): Piece[] {
	const backdrop = [
		piece("before", {}, "background"),
		piece("after", { opacity: share }, "background"),
	];
	if (before.length + after.length > MOST_OBJECTS) {
		const contents = [
			piece("before", { opacity: 1 - share }, "content"),
			piece("after", { opacity: share }, "content"),
		];
		return [...backdrop, ...contents];
	}
	const origins = matchObjects(before, after);
	const targets = new Map([...origins].map(([object, origin]) => [origin, object]));
	const leaving = before.map((object, index) => {
		const target = targets.get(object);
		if (target === undefined) return piece("before", { opacity: 1 - share }, index);
		// It stays under the other until that has come up, so that neither shows through.
		const opacity = Math.min(1, 2 - 2 * share);
		return piece("before", { ...towards(object, target, share, scale), opacity }, index);
	});
	const coming = after.map((object, index) => {
		const origin = origins.get(object);
		if (origin === undefined) return piece("after", { opacity: share }, index);
		return piece("after", { ...towards(object, origin, 1 - share, scale), opacity: share }, index);
	});
	return [...backdrop, ...leaving, ...coming];
}
