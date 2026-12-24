import type { OutlinePath, PathPoint } from "./outline-path.ts";

/** The path through points, back to the first one if it is closed. */
export function pathThrough(points: readonly PathPoint[], isClosed: boolean): OutlinePath {
	const steps = points.map((point, index) => ({
		command: index === 0 ? ("M" as const) : ("L" as const),
		points: [point],
	}));
	return isClosed ? [...steps, { command: "Z", points: [] }] : steps;
}
