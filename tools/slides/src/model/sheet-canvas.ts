import type { SlidesColour } from "@openware/tool-sdk/headless";
import type { DrawnFill } from "./fill.ts";
import type { FillTile } from "./fill-tile.ts";
import type { GradientArea } from "./gradient-span.ts";
import type { ImageStep } from "./image-steps.ts";
import type { Piece } from "./laid-pieces.ts";
import type { Matrix } from "./matrix.ts";
import { type OutlinePath, Pen } from "./outline-path.ts";
import type { TagKind } from "./pdf-tags.ts";

/** What fills and lines are painted with. */
export type Paint = Pick<DrawnFill, "colour" | "gradient">;

/** How a line is drawn along a path. Lengths are points. */
export interface Stroke {
	readonly width: number;
	readonly dashes?: readonly number[];
	readonly cap?: number;
	readonly join?: number;
}

/** A rectangle, in points. */
export type Rectangle = Omit<GradientArea, "isPage" | "turn">;

/** How an image is drawn: as transparent as given in percent, with its pixels changed. */
export interface ImageLook {
	readonly transparency: number;
	readonly steps: readonly ImageStep[];
}

/** An image drawn as it is. */
export const PLAIN_IMAGE: ImageLook = { transparency: 0, steps: [] };

/** What a page is drawn on, in points across and down from its top left: a page of a PDF, or its preview on the screen. */
export interface SheetCanvas {
	/** Draws with transforms, clips and paints that end with it. */
	apart(draw: () => Promise<void> | void): Promise<void>;
	/** Moves, turns or scales what is drawn from now on. */
	transform(matrix: Matrix): void;
	/** Where the canvas is now, for `goTo` to go back to. */
	place(): Matrix;
	/** Draws from now on as at a place that the canvas was in before. */
	goTo(place: Matrix): void;
	/** Draws only inside of a path from now on. */
	clip(path: OutlinePath): void;
	/** Fills a path. A gradient runs across `area`. */
	fill(path: OutlinePath, paint: Paint, area: GradientArea): void;
	/** Draws a line along a path. A gradient runs across `area`. */
	stroke(path: OutlinePath, paint: Paint, area: GradientArea, line: Stroke): void;
	/** The size of the image at a path of the presentation, or undefined for one that cannot be read. */
	imageSize(path: string): Promise<{ readonly width: number; readonly height: number } | undefined>;
	/** Draws the image at a path of the presentation over a rectangle. One that cannot be read shows nothing. */
	image(path: string, area: Rectangle, look?: ImageLook): Promise<void>;
	/** Fills a path with what a fill repeats. */
	tile(path: OutlinePath, tile: FillTile): Promise<void>;
	/** Writes a piece of text with its baseline starting at `x`, `y`. */
	text(piece: Piece, x: number, y: number): Promise<void>;
	/** Fills the shapes of a piece's letters, placed as `text` places them, in a colour of their own. They are no text to read or copy, as in a shadow. */
	letters(piece: Piece, colour: SlidesColour, x: number, y: number): void;
	/** Draws what assistive technologies read as `kind`, unless it is part of something already. */
	content(kind: TagKind, draw: () => Promise<void> | void): Promise<void>;
	/** Draws what assistive technologies leave out. */
	decoration(draw: () => Promise<void> | void): Promise<void>;
	/** Groups what `draw` draws in an element of the structure, such as a table's row. */
	group(kind: TagKind, draw: () => Promise<void>): Promise<void>;
}

/** How many times as long as the line is wide a mitred corner is at most. */
export const MITRE_LIMIT = 8;

/** Whether a fill or line shows anything. */
export function isPainted({ colour, gradient }: Paint): boolean {
	return colour !== null || (gradient?.stops.length ?? 0) > 0;
}

/** The outline of a rectangle. */
export function rectanglePath(
	left: number,
	top: number,
	width: number,
	height: number,
): OutlinePath {
	return new Pen()
		.polygon([
			[left, top],
			[left + width, top],
			[left + width, top + height],
			[left, top + height],
		])
		.path();
}

/** Draws a rectangle's outline in one colour. */
export function drawFrame(canvas: SheetCanvas, area: Rectangle, hex: string, line: Stroke): void {
	const { left, top, width, height } = area;
	const paint: Paint = { colour: { hex, theme: null, transparency: 0 }, gradient: null };
	const across = { left, top, width, height, isPage: false };
	canvas.stroke(rectanglePath(left, top, width, height), paint, across, line);
}
