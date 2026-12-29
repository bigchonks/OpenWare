import { turnAngle } from "../shared/turn-angle.ts";
import { type Point, turnedPoint } from "../shared/turned-point.ts";
import type { Drawing } from "./drawing.ts";
import { drawnInside } from "./drawn-inside.ts";

/** The frame of an object on its page, before it is mirrored and turned about its middle. */
export type DrawnFrame = Pick<
	Drawing,
	"left" | "top" | "width" | "height" | "rotation" | "flipH" | "flipV"
>;

/** An object as it stands on its page, turned and mirrored with the groups it is in. */
export interface DrawnObject {
	readonly drawing: Drawing;
	readonly frame: DrawnFrame;
	/** The groups around it, the innermost first. */
	readonly around: readonly DrawnObject[];
}

/** An object with the place of its corner on its page. */
interface StandingObject {
	readonly drawing: Drawing;
	readonly left: number;
	readonly top: number;
}

/** The frame of an object inside another, whose own frame is given with what it is on the page. */
function frameWithin(child: Drawing, own: Drawing, outer: DrawnFrame): DrawnFrame {
	const { width, height, flipH, flipV } = child;
	const away = turnedPoint(
		{
			x: child.left + width / 2 - own.left - own.width / 2,
			y: child.top + height / 2 - own.top - own.height / 2,
		},
		outer.rotation,
	);
	return {
		left: outer.left + outer.width / 2 + away.x - width / 2,
		top: outer.top + outer.height / 2 + away.y - height / 2,
		...{ width, height, flipH, flipV },
		rotation: turnAngle(outer.rotation + child.rotation),
	};
}

/** An object and those inside it. `shown` is the object as the groups around it mirror it. */
function withInner(object: DrawnObject, shown: Drawing): DrawnObject[] {
	const { drawing, frame, around } = object;
	const inner = drawnInside(shown).flatMap((child, at) => {
		const own = drawing.children[at];
		if (own === undefined) return [];
		const placed = frameWithin(child, shown, frame);
		return withInner({ drawing: own, frame: placed, around: [object, ...around] }, child);
	});
	return [object, ...inner];
}

/** An object on its page and all that it holds, each where it is drawn. */
export function drawnObjects({ drawing, left, top }: StandingObject): DrawnObject[] {
	const { width, height, rotation, flipH, flipV } = drawing;
	const frame = { left, top, width, height, rotation, flipH, flipV };
	return withInner({ drawing, frame, around: [] }, drawing);
}

/** Whether an object does not show: it is hidden itself, or a group around it is. */
export function isOutOfSight({
	drawing,
	around,
}: Pick<DrawnObject, "drawing" | "around">): boolean {
	return drawing.hidden || around.some((group) => group.drawing.hidden);
}

/** How far something goes in a group, given how far that is on the page: the group's turn and mirroring taken back. */
export function wayInside({ x, y }: Point, group: DrawnFrame | undefined): Point {
	if (group === undefined) return { x, y };
	const way = turnedPoint({ x, y }, -group.rotation);
	return { x: group.flipH ? -way.x : way.x, y: group.flipV ? -way.y : way.y };
}
