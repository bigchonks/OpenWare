import type { Moment } from "./piece.ts";
import { type Point, polygonPath } from "./polygon-path.ts";

/** The tiles that a slide is laid out in. */
interface Tiling {
	readonly columns: number;
	readonly rows: number;
	/** The corners of a tile about its middle, in halves of its place's width and height. */
	readonly corners: readonly Point[];
	/** Whether every other row starts half a tile further on, as in a honeycomb. */
	readonly isStaggered?: boolean;
	/** How large a tile is drawn now, from 0 to 1, given its place among all and that of its middle, as shares of the slide. */
	sizeOf(index: number, middle: Point): number;
}

/** The path of the tiles of a slide, each as large as it is drawn now. */
export function tilePath({ width, height }: Moment, tiling: Tiling): string {
	const { columns, rows, corners } = tiling;
	const [halfWidth, halfHeight] = [width / columns / 2, height / rows / 2];
	const across = columns + (tiling.isStaggered ? 1 : 0);
	const tiles = Array.from({ length: across * rows }, (_, index) => {
		const [column, row] = [index % across, Math.floor(index / across)];
		const shift = tiling.isStaggered && row % 2 === 1 ? 0 : 0.5;
		const middle: Point = [(column + shift) / columns, (row + 0.5) / rows];
		const size = tiling.sizeOf(index, middle);
		if (size <= 0) return "";
		return polygonPath(
			corners.map(([x, y]) => [
				middle[0] * width + x * size * halfWidth,
				middle[1] * height + y * size * halfHeight,
			]),
		);
	});
	return tiles.join("");
}
