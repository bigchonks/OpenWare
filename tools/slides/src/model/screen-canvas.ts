import type { SlidesColour } from "@openware/tool-sdk/headless";
import type { Glyph } from "@pdf-lib/fontkit";
import type { Gradient } from "./fill.ts";
import type { FillTile } from "./fill-tile.ts";
import {
	type GradientArea,
	type GradientSpan,
	gradientPieces,
	gradientSpan,
} from "./gradient-span.ts";
import type { Piece } from "./laid-pieces.ts";
import { inverted, joined, type Matrix } from "./matrix.ts";
import type { OutlinePath } from "./outline-path.ts";
import type { Sheet } from "./pdf-sheet.ts";
import type { TagKind } from "./pdf-tags.ts";
import { screenPicture } from "./screen-pictures.ts";
import {
	type ImageLook,
	isPainted,
	MITRE_LIMIT,
	type Paint,
	PLAIN_IMAGE,
	type Rectangle,
	type SheetCanvas,
	type Stroke,
} from "./sheet-canvas.ts";
import type { SheetSet } from "./sheets.ts";
import { PLAIN_LETTERS } from "./text-faces.ts";

/** What a page on the screen is drawn from. */
type ScreenSource = Pick<SheetSet, "pack" | "isGrey">;

/** The names a canvas has for the ends and corners of lines, by the numbers PDF gives them. */
const CAPS: readonly CanvasLineCap[] = ["butt", "round", "square"];
const JOINS: readonly CanvasLineJoin[] = ["miter", "round", "bevel"];

/** How far a gradient is drawn each way, which is past the edges of any page. */
const FAR = 100_000;

/** The longest side of the picture of a tile, in pixels. */
const LARGEST_TILE = 2048;

/** The outlines of the letters drawn so far. */
const letters = new WeakMap<Glyph, Path2D>();

function letterPath(glyph: Glyph): Path2D {
	const known = letters.get(glyph);
	if (known !== undefined) return known;
	const path = new Path2D(glyph.path.toSVG());
	letters.set(glyph, path);
	return path;
}

function screenPath(outline: OutlinePath): Path2D {
	const steps = outline.map(({ command, points }) => `${command}${points.flat().join(" ")}`);
	return new Path2D(steps.join(""));
}

/** A colour with its transparency, as #RRGGBBAA. */
function withOpacity({ hex, transparency }: SlidesColour): string {
	const opacity = Math.round((1 - transparency / 100) * 255);
	return `${hex}${opacity.toString(16).padStart(2, "0")}`;
}

/** The places that a gradient runs between, in the space of its area. One that spreads does so as a circle there. */
function placedCoords({ matrix, coords }: GradientSpan): number[] {
	const [across, , , down, left, top] = matrix;
	const reach = Math.max(across, down);
	const isSpreading = coords.length === 6;
	return coords.map((value, index) => {
		if (isSpreading && index % 3 === 2) return value * reach;
		const isAcross = isSpreading ? index % 3 === 0 : index % 2 === 0;
		return isAcross ? value * across + left : value * down + top;
	});
}

/** Draws a page on the screen as `PdfCanvas` draws it in a PDF. */
class ScreenCanvas implements SheetCanvas {
	private readonly context: CanvasRenderingContext2D;
	private readonly source: ScreenSource;
	private matrix: Matrix = [1, 0, 0, 1, 0, 0];

	constructor(context: CanvasRenderingContext2D, source: ScreenSource) {
		this.context = context;
		this.source = source;
	}

	async apart(draw: () => Promise<void> | void): Promise<void> {
		const before = this.matrix;
		this.context.save();
		await draw();
		this.context.restore();
		this.matrix = before;
	}

	transform(matrix: Matrix): void {
		this.matrix = joined(matrix, this.matrix);
		this.context.transform(...matrix);
	}

	place(): Matrix {
		return this.matrix;
	}

	goTo(place: Matrix): void {
		this.transform(joined(place, inverted(this.matrix)));
	}

	clip(path: OutlinePath): void {
		this.context.clip(screenPath(path), "evenodd");
	}

	private gradientStyle({ stops }: Gradient, coords: readonly number[]): CanvasGradient {
		const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = coords;
		const style =
			coords.length === 4
				? this.context.createLinearGradient(a, b, c, d)
				: this.context.createRadialGradient(a, b, c, d, e, f);
		for (const { position, colour } of stops) {
			style.addColorStop(Math.min(1, Math.max(0, position)), withOpacity(colour));
		}
		return style;
	}

	/** Fills a path with each piece of a gradient. */
	private fillGradient(path: OutlinePath, gradient: Gradient, area: GradientArea): void {
		const { context } = this;
		for (const { path: piece, span } of gradientPieces(gradient, area)) {
			context.save();
			context.clip(screenPath(path), "evenodd");
			if (piece !== null) context.clip(screenPath(piece));
			context.transform(...span.matrix);
			context.fillStyle = this.gradientStyle(gradient, span.coords);
			context.fillRect(-FAR, -FAR, 2 * FAR, 2 * FAR);
			context.restore();
		}
	}

	fill(path: OutlinePath, { colour, gradient }: Paint, area: GradientArea): void {
		if (gradient !== null && gradient.stops.length > 0) {
			this.fillGradient(path, gradient, area);
			return;
		}
		if (colour === null) return;
		const { context } = this;
		context.save();
		context.fillStyle = withOpacity(colour);
		context.fill(screenPath(path), "evenodd");
		context.restore();
	}

	/** Draws a tile once, on a canvas of its own as fine as this one. */
	private async tilePicture({ width, height, parts }: FillTile): Promise<HTMLCanvasElement> {
		const { a, b, c, d } = this.context.getTransform();
		const pixels = (length: number, scale: number) =>
			Math.min(LARGEST_TILE, Math.max(1, Math.ceil(length * scale)));
		const picture = document.createElement("canvas");
		picture.width = pixels(width, Math.hypot(a, b));
		picture.height = pixels(height, Math.hypot(c, d));
		const context = picture.getContext("2d");
		if (context === null) return picture;
		context.scale(picture.width / width, picture.height / height);
		const canvas = new ScreenCanvas(context, this.source);
		for (const part of parts) {
			if ("path" in part) {
				context.fillStyle = withOpacity(part.colour);
				context.fill(screenPath(part.path));
				continue;
			}
			await canvas.apart(async () => {
				canvas.transform(part.place);
				await canvas.image(part.image, { left: 0, top: 0, ...part.size });
			});
		}
		return picture;
	}

	async tile(path: OutlinePath, tile: FillTile): Promise<void> {
		const { context } = this;
		const picture = await this.tilePicture(tile);
		const pattern = context.createPattern(picture, "repeat");
		if (pattern === null) return;
		pattern.setTransform(
			new DOMMatrix([...tile.matrix]).scale(
				tile.width / picture.width,
				tile.height / picture.height,
			),
		);
		context.save();
		context.globalAlpha = 1 - tile.transparency / 100;
		context.fillStyle = pattern;
		context.fill(screenPath(path), "evenodd");
		context.restore();
	}

	private strokeStyle({ colour, gradient }: Paint, area: GradientArea): string | CanvasGradient {
		if (gradient !== null && gradient.stops.length > 0) {
			return this.gradientStyle(gradient, placedCoords(gradientSpan(gradient, area)));
		}
		return colour === null ? "transparent" : withOpacity(colour);
	}

	stroke(path: OutlinePath, paint: Paint, area: GradientArea, line: Stroke): void {
		if (!isPainted(paint) || line.width <= 0) return;
		const { context } = this;
		context.save();
		context.strokeStyle = this.strokeStyle(paint, area);
		context.lineWidth = line.width;
		context.lineCap = CAPS[line.cap ?? 0] ?? "butt";
		context.lineJoin = JOINS[line.join ?? 0] ?? "miter";
		context.miterLimit = MITRE_LIMIT;
		context.setLineDash([...(line.dashes ?? [])]);
		context.stroke(screenPath(path));
		context.restore();
	}

	async imageSize(path: string) {
		const picture = await screenPicture(this.source.pack, path);
		return picture && { width: picture.naturalWidth, height: picture.naturalHeight };
	}

	async image(
		path: string,
		{ left, top, width, height }: Rectangle,
		{ transparency, steps }: ImageLook = PLAIN_IMAGE,
	): Promise<void> {
		const picture = await screenPicture(this.source.pack, path, steps);
		if (picture === undefined) return;
		const { context } = this;
		context.save();
		context.globalAlpha = 1 - transparency / 100;
		context.drawImage(picture, left, top, width, height);
		context.restore();
	}

	async text(piece: Piece, x: number, y: number): Promise<void> {
		this.letters(piece, piece.format.colour, x, y);
	}

	letters({ text, face, format }: Piece, colour: SlidesColour, x: number, y: number): void {
		const { context } = this;
		const size = format.size / face.font.unitsPerEm;
		context.save();
		context.fillStyle = withOpacity(colour);
		context.translate(x, y);
		// Letters count up from their baseline.
		context.scale(size, -size);
		for (const glyph of face.font.layout(text, PLAIN_LETTERS).glyphs) {
			context.fill(letterPath(glyph));
			context.translate(glyph.advanceWidth + format.spacing / size, 0);
		}
		context.restore();
	}

	async content(_: TagKind, draw: () => Promise<void> | void): Promise<void> {
		await draw();
	}

	async decoration(draw: () => Promise<void> | void): Promise<void> {
		await draw();
	}

	async group(_: TagKind, draw: () => Promise<void>): Promise<void> {
		await draw();
	}
}

/** Draws a page on a new canvas, `scale` pixels per point. */
export async function screenSheet(
	{ size, draw }: Sheet,
	source: ScreenSource,
	scale: number,
): Promise<HTMLCanvasElement> {
	const page = document.createElement("canvas");
	page.width = Math.max(1, Math.round(size.width * scale));
	page.height = Math.max(1, Math.round(size.height * scale));
	const context = page.getContext("2d");
	if (context === null) throw new Error("The browser has no canvas to draw on");
	context.fillStyle = "#FFFFFF";
	context.fillRect(0, 0, page.width, page.height);
	context.scale(scale, scale);
	await draw(new ScreenCanvas(context, source));
	if (source.isGrey) {
		// Takes the colours out of the images, whose edges blend with what is around them.
		context.globalCompositeOperation = "saturation";
		context.fillRect(0, 0, size.width, size.height);
	}
	return page;
}
