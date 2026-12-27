import type { AdjustHandle, Adjustment, ShapeHandles } from "./adjust-handle.ts";
import { ARROW_HANDLES } from "./arrow-handles.ts";
import { BASIC_HANDLES } from "./basic-handles.ts";
import { OTHER_HANDLES } from "./other-handles.ts";
import type { PathPoint } from "./outline-path.ts";
import { boxOf, type PresetShape, UNITS } from "./preset-outline.ts";
import { withinTurn } from "./turn-point.ts";

const HANDLES: ReadonlyMap<string, ShapeHandles> = new Map(
	Object.entries({ ...BASIC_HANDLES, ...ARROW_HANDLES, ...OTHER_HANDLES }),
);

/** How many times the values that an adjustment may have are halved to find the one a handle was dragged to, which is far below a whole one. */
const HALVINGS = 60;

/** The adjustment handles of a shape, from its frame's top-left corner. One with a geometry of its own has none. */
export function adjustHandles(shape: PresetShape): readonly AdjustHandle[] {
	if (shape.custom !== undefined) return [];
	return HANDLES.get(shape.preset)?.(boxOf(shape)) ?? [];
}

function withAdjustment(shape: PresetShape, name: string, value: number): PresetShape {
	return { ...shape, adjustments: { ...shape.adjustments, [name]: Math.round(value) } };
}

/** The ways in which a handle follows the pointer by its place alone, and what each measures of a place in the frame. */
const MEASURES = {
	across: ([x]: PathPoint) => x,
	down: ([, y]: PathPoint) => y,
	away: ([x, y]: PathPoint, { width, height }: PresetShape) =>
		Math.hypot(x - width / 2, y - height / 2),
};

type Way = keyof typeof MEASURES;

/** The value of an adjustment, among those it takes, that puts its handle nearest to a place as `way` measures it. */
function valueAt(shape: PresetShape, index: number, way: Way, to: PathPoint): PresetShape {
	const adjustment = adjustHandles(shape)[index]?.[way];
	if (adjustment === undefined) return shape;
	const { name } = adjustment;
	const measure = (value: number) => {
		const adjustments = { ...shape.adjustments, [name]: value };
		const at = adjustHandles({ ...shape, adjustments })[index]?.at ?? to;
		return MEASURES[way](at, shape);
	};
	let [low, high] = [adjustment.least * UNITS.share, adjustment.most * UNITS.share];
	const [target, isRising] = [MEASURES[way](to, shape), measure(high) >= measure(low)];
	for (let step = 0; step < HALVINGS; step++) {
		const middle = (low + high) / 2;
		if (measure(middle) < target === isRising) low = middle;
		else high = middle;
	}
	return withAdjustment(shape, name, (low + high) / 2);
}

/** An angle among those that an adjustment takes, or the nearer end of them. */
function heldAngle(degrees: number, { least, most }: Adjustment): number {
	if (degrees <= most) return Math.max(least, degrees);
	return degrees - most < least + 360 - degrees ? most : least;
}

/** The shape with the adjustment of a handle that turns about the middle set by the direction of a place. */
function turnedTo(shape: PresetShape, index: number, [x, y]: PathPoint): PresetShape {
	const turn = adjustHandles(shape)[index]?.turn;
	if (turn === undefined) return shape;
	const direction = Math.atan2(y - shape.height / 2, x - shape.width / 2);
	const degrees = withinTurn((direction * 180) / Math.PI - (turn.zero ?? 0));
	return withAdjustment(shape, turn.name, heldAngle(degrees, turn) * UNITS.angle);
}

/** The adjustments of a shape, by name, once one of its handles is dragged to a place in its frame. Each stays among the values that the preset takes. */
export function draggedAdjustments(
	shape: PresetShape,
	index: number,
	to: PathPoint,
): PresetShape["adjustments"] {
	const turned = turnedTo(shape, index, to);
	const ways: readonly Way[] = ["across", "down", "away"];
	return ways.reduce((changed, way) => valueAt(changed, index, way, to), turned).adjustments;
}
