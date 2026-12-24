import { changeTransforms, hasTransform } from "./change-transforms.ts";
import { groupsAround, selectedObjects } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { type Point, turnPoint } from "./turn-point.ts";
import { emuOf } from "./units.ts";
import {
	childElements,
	element,
	findChild,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

const ORIGIN: Point = { x: 0, y: 0 };

/** The selected objects that can be moved, back to front. One inside a selected group moves with the group. */
export function movingObjects(): DrawnObject[] {
	const selected = selectedObjects().filter(hasTransform);
	const names = new Set(selected.map(({ name }) => name));
	return selected.filter(({ name }) => !groupsAround(name).some((group) => names.has(group.name)));
}

/** A length on the slide as one in a group drawn `scale` times larger. A group of no size moves nothing in it. */
function lengthInside(length: number, scale: number): number {
	return scale === 0 ? 0 : length / scale;
}

/** A move on the slide, in points, as the groups holding the object see it, in the whole units that files hold. */
export function moveInside(object: DrawnObject, move: Point): Point {
	const turn = groupsAround(object.name).reduce((sum, { rotation }) => sum + rotation, 0);
	const { x, y } = turnPoint(move, ORIGIN, -turn);
	return {
		x: emuOf(lengthInside(x, object.groupScale.x)),
		y: emuOf(lengthInside(y, object.groupScale.y)),
	};
}

/** A transform with the place it gives moved. */
function withMove(transform: XmlElement, move: Point): XmlElement {
	const offset = findChild(transform, "a:off");
	const moved = element("a:off", {
		x: numberAttribute(offset, "x", 0) + move.x,
		y: numberAttribute(offset, "y", 0) + move.y,
	});
	const others = childElements(transform).filter((each) => each !== offset);
	return withChildren(transform, [moved, ...others]);
}

/** Moves objects of the current slide, each as far as `moveOf` gives for it, in points on the slide. Those that stay where they are keep their elements. */
export function moveObjects(
	objects: readonly DrawnObject[],
	moveOf: (object: DrawnObject) => Point,
): void {
	const moves = new Map(objects.map((object) => [object, moveInside(object, moveOf(object))]));
	const isMoved = ({ x, y }: Point) => x !== 0 || y !== 0;
	const moved = objects.filter((object) => isMoved(moves.get(object) ?? ORIGIN));
	changeTransforms(
		moved,
		(object) => (transform) => withMove(transform, moves.get(object) ?? ORIGIN),
	);
}
