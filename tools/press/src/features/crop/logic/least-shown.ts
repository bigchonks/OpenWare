import type { Edges } from "./cropped-frame.ts";

interface Box {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** The edges that a drag asks for, each held where it still leaves `least` of the picture, which stands in the frame at `box`. */
export function leastShown(
	edges: Edges,
	{ left, top, width, height }: Box,
	frame: { readonly width: number; readonly height: number },
	least: number,
): Edges {
	return {
		left: Math.min(edges.left, Math.min(frame.width, left + width) - least),
		top: Math.min(edges.top, Math.min(frame.height, top + height) - least),
		right: Math.min(edges.right, frame.width - Math.max(0, left) - least),
		bottom: Math.min(edges.bottom, frame.height - Math.max(0, top) - least),
	};
}
