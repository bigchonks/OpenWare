import type { SlidesColour } from "@openware/tool-sdk/headless";
import {
	beginMarkedContent,
	beginText,
	clipEvenOdd,
	concatTransformationMatrix,
	drawObject,
	endMarkedContent,
	endPath,
	endText,
	PDFDict,
	type PDFImage,
	PDFName,
	PDFOperator,
	PDFOperatorNames,
	type PDFPage,
	type PDFStream,
	popGraphicsState,
	pushGraphicsState,
	setCharacterSpacing,
	setDashPattern,
	setFillingRgbColor,
	setFontAndSize,
	setGraphicsState,
	setLineCap,
	setLineJoin,
	setLineWidth,
	setStrokingRgbColor,
	setTextMatrix,
	showText,
	stroke,
} from "pdf-lib";
import { rgbOf } from "./colour-maths.ts";
import type { Gradient } from "./fill.ts";
import type { FillTile } from "./fill-tile.ts";
import {
	type GradientArea,
	type GradientSpan,
	gradientPieces,
	gradientSpan,
} from "./gradient-span.ts";
import type { Piece } from "./laid-pieces.ts";
import { letterOutline } from "./letter-outline.ts";
import { inverted, joined, type Matrix } from "./matrix.ts";
import type { OutlinePath } from "./outline-path.ts";
import { pathOperators } from "./path-operators.ts";
import { gradientMask, gradientPattern, isSeeThrough } from "./pdf-gradient.ts";
import type { PdfResources } from "./pdf-resources.ts";
import type { PdfTags, TagKind } from "./pdf-tags.ts";
import { tilePattern } from "./pdf-tile.ts";
import {
	type ImageLook,
	isPainted,
	MITRE_LIMIT,
	type Paint,
	PLAIN_IMAGE,
	type Rectangle,
	rectanglePath,
	type SheetCanvas,
	type Stroke,
} from "./sheet-canvas.ts";
import { PLAIN_LETTERS } from "./text-faces.ts";

/** What a page is drawn with. */
export interface CanvasTools {
	readonly resources: PdfResources;
	/** The document's structure, or null for a PDF without tags. */
	readonly tags: PdfTags | null;
	/** Whether images are drawn without their colours. */
	readonly isGrey: boolean;
}

/** The operators that name a colour space and paint with a pattern, for filling and for stroking. */
const PATTERN_OPERATORS = {
	fill: [PDFOperatorNames.NonStrokingColorspace, PDFOperatorNames.NonStrokingColorN],
	stroke: [PDFOperatorNames.StrokingColorspace, PDFOperatorNames.StrokingColorN],
} as const;

type PaintColour = Pick<SlidesColour, "hex" | "transparency">;

const BLACK: PaintColour = { hex: "#000000", transparency: 0 };

/** Draws on a page of a PDF, in points across and down from its top left. */
export class PdfCanvas implements SheetCanvas {
	private readonly resources: PdfResources;
	private readonly isGrey: boolean;
	private readonly tags: PdfTags | null;
	private readonly page: PDFPage;
	/** Takes a point to its place in the page's own space, which counts up from the bottom left. */
	private matrix: Matrix;
	/** Whether what is drawn now is marked already, as what it is or as decoration. */
	private isMarked = false;
	private names = 0;
	/** Whether an image has brought its colours to a page without any. */
	private hasColours = false;

	constructor(page: PDFPage, { resources, tags, isGrey }: CanvasTools) {
		this.page = page;
		this.isGrey = isGrey;
		this.resources = resources;
		this.tags = tags;
		this.matrix = [1, 0, 0, -1, 0, page.getHeight()];
		this.add(concatTransformationMatrix(...this.matrix));
		if (tags === null) return;
		const { context } = page.doc;
		page.node.set(PDFName.of("StructParents"), context.obj(tags.startPage(page.ref)));
		page.node.set(PDFName.of("Tabs"), PDFName.of("S"));
	}

	private add(...operators: readonly PDFOperator[]): void {
		this.page.pushOperators(...operators);
	}

	/** Draws with transforms, clips and paints that end with it. */
	async apart(draw: () => Promise<void> | void): Promise<void> {
		const before = this.matrix;
		this.add(pushGraphicsState());
		await draw();
		this.add(popGraphicsState());
		this.matrix = before;
	}

	/** Moves, turns or scales what is drawn from now on. */
	transform(matrix: Matrix): void {
		this.matrix = joined(matrix, this.matrix);
		this.add(concatTransformationMatrix(...matrix));
	}

	/** Where the canvas is now, for `goTo` to go back to. */
	place(): Matrix {
		return this.matrix;
	}

	/** Draws from now on as at a place that the canvas was in before. */
	goTo(place: Matrix): void {
		this.transform(joined(place, inverted(this.matrix)));
	}

	private trace(path: OutlinePath): void {
		this.add(...pathOperators(path));
	}

	/** Draws only inside of a path from now on. */
	clip(path: OutlinePath): void {
		this.trace(path);
		this.add(clipEvenOdd(), endPath());
	}

	private setState(name: string, state: PDFDict): void {
		this.page.node.setExtGState(PDFName.of(name), state);
		this.add(setGraphicsState(name));
	}

	private setOpacity(transparency: number): void {
		if (transparency === 0) return;
		const opacity = 1 - transparency / 100;
		const name = `Opacity${Math.round(transparency * 1000)}`;
		this.setState(name, this.page.doc.context.obj({ ca: opacity, CA: opacity }));
	}

	private newName(kind: string): string {
		this.names += 1;
		return `${kind}${this.names}`;
	}

	private addPattern(pattern: PDFDict | PDFStream): PDFName {
		const { Resources: resources } = this.page.node.normalizedEntries();
		const key = PDFName.of("Pattern");
		const { context } = this.page.doc;
		const patterns = resources.lookupMaybe(key, PDFDict) ?? context.obj({});
		resources.set(key, patterns);
		const name = PDFName.of(this.newName("Pattern"));
		patterns.set(name, context.register(pattern));
		return name;
	}

	/** Paints with a pattern from now on. */
	private setPattern(pattern: PDFDict | PDFStream, use: "fill" | "stroke"): void {
		const name = this.addPattern(pattern);
		const [space, paint] = PATTERN_OPERATORS[use];
		this.add(PDFOperator.of(space, [PDFName.of("Pattern")]), PDFOperator.of(paint, [name]));
	}

	private setGradient(
		gradient: Gradient,
		{ span, area }: { span: GradientSpan; area: GradientArea },
		use: "fill" | "stroke",
	): void {
		const { context } = this.page.doc;
		if (isSeeThrough(gradient)) {
			this.setState(this.newName("Mask"), gradientMask(context, gradient, span, area));
		}
		const place = (matrix: Matrix) => joined(matrix, this.matrix);
		this.setPattern(gradientPattern(context, gradient, span, place), use);
	}

	private setColour({ hex, transparency }: PaintColour, use: "fill" | "stroke"): void {
		this.setOpacity(transparency);
		const setColour = use === "fill" ? setFillingRgbColor : setStrokingRgbColor;
		this.add(setColour(...rgbOf(hex)));
	}

	/** Fills a path with each piece of a gradient. */
	private fillGradient(path: OutlinePath, gradient: Gradient, area: GradientArea): void {
		for (const { path: piece, span } of gradientPieces(gradient, area)) {
			this.add(pushGraphicsState());
			if (piece !== null) this.clip(path);
			this.setGradient(gradient, { span, area }, "fill");
			this.trace(piece ?? path);
			this.add(PDFOperator.of(PDFOperatorNames.FillEvenOdd), popGraphicsState());
		}
	}

	/** Fills a path. A gradient runs across `area`. */
	fill(path: OutlinePath, paint: Paint, area: GradientArea): void {
		if (!isPainted(paint)) return;
		if (paint.gradient !== null && paint.gradient.stops.length > 0) {
			this.fillGradient(path, paint.gradient, area);
			return;
		}
		this.add(pushGraphicsState());
		this.setColour(paint.colour ?? BLACK, "fill");
		this.trace(path);
		this.add(PDFOperator.of(PDFOperatorNames.FillEvenOdd), popGraphicsState());
	}

	/** Fills a path with what a fill repeats. */
	async tile(path: OutlinePath, tile: FillTile): Promise<void> {
		const place = joined(tile.matrix, this.matrix);
		const pattern = await tilePattern(this.resources, tile, place);
		this.add(pushGraphicsState());
		this.setOpacity(tile.transparency);
		this.setPattern(pattern, "fill");
		this.trace(path);
		this.add(PDFOperator.of(PDFOperatorNames.FillEvenOdd), popGraphicsState());
		this.hasColours ||= this.isGrey;
	}

	/** Draws a line along a path. A gradient runs across `area`. */
	stroke(path: OutlinePath, paint: Paint, area: GradientArea, line: Stroke): void {
		if (!isPainted(paint) || line.width <= 0) return;
		this.add(pushGraphicsState());
		const { colour, gradient } = paint;
		if (gradient !== null && gradient.stops.length > 0) {
			this.setGradient(gradient, { span: gradientSpan(gradient, area), area }, "stroke");
		} else {
			this.setColour(colour ?? BLACK, "stroke");
		}
		this.add(
			setLineWidth(line.width),
			setLineCap(line.cap ?? 0),
			setLineJoin(line.join ?? 0),
			PDFOperator.of(PDFOperatorNames.SetLineMiterLimit, [String(MITRE_LIMIT)]),
			setDashPattern([...(line.dashes ?? [])], 0),
		);
		this.trace(path);
		this.add(stroke(), popGraphicsState());
	}

	imageSize(path: string): Promise<PDFImage | undefined> {
		return this.resources.image(path);
	}

	/** Ends the page: takes the colours of its images out where it is grey. All of it at once, as the edges of images blend with what is around them. */
	async finish(): Promise<void> {
		if (!this.hasColours) return;
		const { width, height } = this.page.getSize();
		await this.decoration(() =>
			this.apart(() => {
				this.setState("NoColours", this.page.doc.context.obj({ BM: "Saturation" }));
				this.add(setFillingRgbColor(1, 1, 1));
				this.trace(rectanglePath(0, 0, width, height));
				this.add(PDFOperator.of(PDFOperatorNames.FillEvenOdd));
			}),
		);
	}

	/** Draws an image over a rectangle. */
	async image(
		path: string,
		{ left, top, width, height }: Rectangle,
		{ transparency, steps }: ImageLook = PLAIN_IMAGE,
	): Promise<void> {
		const image = await this.resources.image(path, steps);
		if (image === undefined) return;
		const name = PDFName.of(`Image${image.ref.objectNumber}`);
		this.page.node.setXObject(name, image.ref);
		this.add(pushGraphicsState());
		this.setOpacity(transparency);
		this.add(
			concatTransformationMatrix(width, 0, 0, -height, left, top + height),
			drawObject(name),
			popGraphicsState(),
		);
		this.hasColours = this.isGrey;
	}

	/** Writes a piece of text with its baseline starting at `x`, `y`. */
	async text({ text, face, format }: Piece, x: number, y: number): Promise<void> {
		const font = await this.resources.font(face);
		const name = PDFName.of(`Font${font.ref.objectNumber}`);
		this.page.node.setFontDictionary(name, font.ref);
		this.add(pushGraphicsState());
		this.setOpacity(format.colour.transparency);
		this.add(
			setFillingRgbColor(...rgbOf(format.colour.hex)),
			beginText(),
			setFontAndSize(name, format.size),
			setCharacterSpacing(format.spacing),
			// Letters count up from their baseline.
			setTextMatrix(1, 0, 0, -1, x, y),
			showText(font.encodeText(text)),
			endText(),
			popGraphicsState(),
		);
	}

	/** Fills the shapes of a piece's letters, placed as `text` places them. */
	letters({ text, face, format }: Piece, colour: SlidesColour, x: number, y: number): void {
		const size = format.size / face.font.unitsPerEm;
		this.add(pushGraphicsState());
		this.setOpacity(colour.transparency);
		this.add(
			setFillingRgbColor(...rgbOf(colour.hex)),
			// Letters count up from their baseline.
			concatTransformationMatrix(size, 0, 0, -size, x, y),
		);
		for (const glyph of face.font.layout(text, PLAIN_LETTERS).glyphs) {
			this.trace(letterOutline(glyph));
			this.add(
				PDFOperator.of(PDFOperatorNames.FillNonZero),
				concatTransformationMatrix(1, 0, 0, 1, glyph.advanceWidth + format.spacing / size, 0),
			);
		}
		this.add(popGraphicsState());
	}

	private async marking(start: PDFOperator, draw: () => Promise<void> | void): Promise<void> {
		this.isMarked = true;
		this.add(start);
		await draw();
		this.add(endMarkedContent());
		this.isMarked = false;
	}

	/** Draws what assistive technologies read as `kind`, unless it is part of something already. */
	async content(kind: TagKind, draw: () => Promise<void> | void): Promise<void> {
		const { tags } = this;
		if (tags === null || this.isMarked) {
			await draw();
			return;
		}
		await tags.inside(kind, () => {
			const properties = `<</MCID ${tags.markContent()}>>`;
			const name = PDFName.of(kind.role);
			const start = PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [name, properties]);
			return this.marking(start, draw);
		});
	}

	/** Draws what assistive technologies leave out. */
	async decoration(draw: () => Promise<void> | void): Promise<void> {
		if (this.tags === null || this.isMarked) await draw();
		else await this.marking(beginMarkedContent("Artifact"), draw);
	}

	/** Groups what `draw` draws in an element of the structure, such as a table's row. */
	async group(kind: TagKind, draw: () => Promise<void>): Promise<void> {
		if (this.tags === null || this.isMarked) await draw();
		else await this.tags.inside(kind, draw);
	}
}
