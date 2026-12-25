import { turnAngle } from "../shared/turn-angle.ts";
import type { Drawing } from "./drawing.ts";

/** An object with all it holds, moved in the outermost one. */
function moved(drawing: Drawing, across: number, down: number): Drawing {
	return {
		...drawing,
		left: drawing.left + across,
		top: drawing.top + down,
		children: drawing.children.map((child) => moved(child, across, down)),
	};
}

/** An object in a group as that mirrors it: on the other side, facing the other way. */
function mirrored(child: Drawing, { left, top, width, height, flipH, flipV }: Drawing): Drawing {
	const across = flipH ? 2 * left + width - 2 * child.left - child.width : 0;
	const down = flipV ? 2 * top + height - 2 * child.top - child.height : 0;
	return {
		...moved(child, across, down),
		flipH: child.flipH !== flipH,
		flipV: child.flipV !== flipV,
		rotation: flipH === flipV ? child.rotation : turnAngle(-child.rotation),
	};
}

/** The objects inside a group as they are drawn, which are mirrored with it. The file keeps them as they were. */
export function drawnInside(group: Drawing): readonly Drawing[] {
	if (!group.flipH && !group.flipV) return group.children;
	return group.children.map((child) => mirrored(child, group));
}
