import type { SlidesColour } from "@openware/tool-sdk/headless";
import type { DrawnFill } from "./fill.ts";
import { type GradientArea, unturnedArea } from "./gradient-span.ts";
import { TILE_ALIGNMENTS, type TileSettings } from "./image-layout.ts";
import { joined, type Matrix, moved } from "./matrix.ts";
import { type OutlinePath, Pen } from "./outline-path.ts";
import { ownSize } from "./own-size.ts";
import { PATTERN_SIDE, type Pattern, patternPath } from "./pattern-fill.ts";
import type { PixelSize } from "./picture-size.ts";

/** An image in a tile. */
interface TileImage {
	/** Its path in the presentation. */
	readonly image: string;
	readonly size: PixelSize;
	/** Takes the image from the tile's corner to its place in the tile. */
	readonly place: Matrix;
}

/** An outline in a tile, filled with a colour. */
interface TileOutline {
	readonly path: OutlinePath;
	readonly colour: SlidesColour;
}

/** What a fill repeats over a shape. Lengths are points. */
export interface FillTile {
	readonly width: number;
	readonly height: number;
	/** Takes the first tile from the origin to its place in the shape. */
	readonly matrix: Matrix;
	/** A share of 100 percent. */
	readonly transparency: number;
	readonly parts: readonly (TileImage | TileOutline)[];
}

/** The shortest side of an image's tile, so that a file cannot ask for endlessly many. */
const LEAST_SIDE = 1;

function patternTile({ preset, foreground, background }: Pattern, area: GradientArea): FillTile {
	const side = PATTERN_SIDE;
	const square = new Pen(side)
		.polygon([
			[0, 0],
			[1, 0],
			[1, 1],
			[0, 1],
		])
		.path();
	return {
		width: side,
		height: side,
		matrix: moved(area.left, area.top),
		transparency: 0,
		parts: [
			{ path: square, colour: background },
			{ path: patternPath(preset), colour: foreground },
		],
	};
}

/** The copies of an image in the tile that repeats: one, or with each mirrored one beside it. */
function mirroredParts(
	image: string,
	size: PixelSize,
	mirror: TileSettings["mirror"],
): TileImage[] {
	const { width, height } = size;
	const across: Matrix[] = [[1, 0, 0, 1, 0, 0]];
	if (mirror.includes("x")) across.push([-1, 0, 0, 1, 2 * width, 0]);
	const down: Matrix[] = [[1, 0, 0, 1, 0, 0]];
	if (mirror.includes("y")) down.push([1, 0, 0, -1, 0, 2 * height]);
	return across.flatMap((first) =>
		down.map((next) => ({ image, size, place: joined(first, next) })),
	);
}

/** How long a side of an image's tile is once it is scaled by a share of 100 percent. */
function scaledSide(length: number, percent: number): number {
	return Math.max(LEAST_SIDE, (length * Math.abs(percent)) / 100);
}

/** The place of the first tile of an image. */
function tileCorner(tile: TileSettings, size: PixelSize, area: GradientArea): Matrix {
	const [across, down] = TILE_ALIGNMENTS[tile.alignment];
	return moved(
		area.left + (area.width - size.width) * across + tile.offsetX,
		area.top + (area.height - size.height) * down + tile.offsetY,
	);
}

/** What a fill repeats over an area, or null for one that repeats nothing, as an image that cannot be read. */
export function fillTile(
	{ image, layout, pattern }: Pick<DrawnFill, "image" | "layout" | "pattern">,
	area: GradientArea,
): FillTile | null {
	if (pattern !== null) return patternTile(pattern, area);
	const own = ownSize({ image });
	const tile = layout?.tile ?? null;
	if (image === null || layout === null || tile === null || own === undefined) return null;
	const size = {
		width: scaledSide(own.width, tile.scaleX),
		height: scaledSide(own.height, tile.scaleY),
	};
	const unturned = layout.turns ? { area, back: moved(0, 0) } : unturnedArea(area);
	return {
		width: size.width * (tile.mirror.includes("x") ? 2 : 1),
		height: size.height * (tile.mirror.includes("y") ? 2 : 1),
		matrix: joined(tileCorner(tile, size, unturned.area), unturned.back),
		transparency: layout.transparency,
		parts: mirroredParts(image, size, tile.mirror),
	};
}
