import type { OutlinePath, PathPoint } from "./outline-path.ts";
import { pathCorners } from "./path-corners.ts";
import { pointAlong } from "./path-stretches.ts";
import { pathThrough } from "./path-through.ts";

/** A line through points without its first `length` points. */
function withoutStart(line: readonly PathPoint[], length: number): readonly PathPoint[] {
	const [first, second, ...others] = line;
	if (length <= 0 || first === undefined || second === undefined) return line;
	const piece = Math.hypot(second[0] - first[0], second[1] - first[1]);
	if (piece <= length && others.length > 0)
		return withoutStart([second, ...others], length - piece);
	const share = Math.min(1, length / piece);
	return [pointAlong([first, second], share), second, ...others];
}

/** An open path that stops `start` and `end` points short of its ends. */
export function shortenPath(path: OutlinePath, start: number, end: number): OutlinePath {
	if (start === 0 && end === 0) return path;
	const lines = pathCorners(path);
	return lines.flatMap((line, index) => {
		const begun = index === 0 ? withoutStart(line, start) : line;
		const isLast = index === lines.length - 1;
		const ended = isLast ? withoutStart(begun.toReversed(), end).toReversed() : begun;
		return pathThrough(ended, false);
	});
}
