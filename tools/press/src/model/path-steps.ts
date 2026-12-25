import type { PathPoint, Pen } from "./outline-path.ts";

/** A part of an ellipse: its radii, where it starts and how far it goes, in degrees. */
interface Arc {
	readonly arc: readonly [across: number, down: number, start: number, sweep: number];
}

/** A path on a grid: where it starts, then where lines go and arcs run. */
export type GridPath = readonly [start: PathPoint, ...steps: (PathPoint | Arc)[]];

export function arc(...given: Arc["arc"]): Arc {
	return { arc: given };
}

/** Draws a path with `pen`. */
export function followPath<P extends Pen>(pen: P, [start, ...steps]: GridPath): P {
	pen.move(...start);
	for (const step of steps) {
		if ("arc" in step) pen.arc(...step.arc);
		else pen.line(step);
	}
	return pen;
}
