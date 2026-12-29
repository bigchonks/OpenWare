import type { Edges } from "./cropped-frame.ts";

/** How far the edges of a frame go inwards to leave the largest part of its middle whose width is `ratio` of its height. */
export function ratioEdges(
	{ width, height }: { readonly width: number; readonly height: number },
	ratio: number,
): Edges {
	const across = (width - Math.min(width, height * ratio)) / 2;
	const down = (height - Math.min(height, width / ratio)) / 2;
	return { left: across, top: down, right: across, bottom: down };
}
