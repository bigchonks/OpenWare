import {
	appendBezierCurve,
	beginMarkedContent,
	beginText,
	clipEvenOdd,
	closePath,
	concatTransformationMatrix,
	drawObject,
	endMarkedContent,
	endPath,
	endText,
	lineTo,
	moveTo,
	PDFDict,
	type PDFImage,
	PDFName,
	PDFOperator,
	PDFOperatorNames,
	type PDFPage,
	popGraphicsState,
	pushGraphicsState,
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
import type { DrawnFill } from "./fill.ts";
import type { Piece } from "./laid-pieces.ts";
import { inverted, joined, type Matrix } from "./matrix.ts";
import { type OutlinePath, Pen } from "./outline-path.ts";
import { type GradientArea, gradientMask, gradientPattern, isSeeThrough } from "./pdf-gradient.ts";
import type { PdfResources } from "./pdf-resources.ts";
import type { PdfTags, TagKind } from "./pdf-tags.ts";

/** What fills and lines are painted with. */
export type Paint = Pick<DrawnFill, "colour" | "gradient">;

/** How a line is drawn along a path. Lengths are points. */
export interface Stroke {
	readonly width: number;
	readonly dashes?: readonly number[];
	readonly cap?: number;
	readonly join?: number;
}

/** What a page is drawn with. */
export interface CanvasTools {
	readonly resources: PdfResources;
	/** The document's structure, or null for a PDF without tags. */
	readonly tags: PdfTags | null;
}

/** How many times as long as the line is wide a mitred corner is at most. */
const MITRE_LIMIT = 8;

/** The operators that name a colour space and paint with a pattern, for filling and for stroking. */
const PATTERN_OPERATORS = {
	fill: [PDFOperatorNames.NonStrokingColorspace, PDFOperatorNames.NonStrokingColorN],
	stroke: [PDFOperatorNames.StrokingColorspace, PDFOperatorNames.StrokingColorN],
} as const;

/** Whether a fill or line shows anything. */
export function isPainted({ colour, gradient }: Paint): boolean {
	return colour !== null || (gradient?.stops.length ?? 0) > 0;
}

/** The outline of a rectangle. */
export function rectanglePath(left: number, top: number, width: number, height: number) {
	return new Pen()
		.polygon([
			[left, top],
			[left + width, top],
			[left + width, top + height],
			[left, top + height],
		])
		.path();
}

/** Draws on a page of a PDF, in points across and down from its top left. */
export class PdfCanvas {
	readonly resources: PdfResources;
	private readonly tags: PdfTags | null;
	private readonly page: PDFPage;
	/** Takes a point to its place in the page's own space, which counts up from the bottom left. */
	private matrix: Matrix;
	/** Whether what is drawn now is marked already, as what it is or as decoration. */
	private isMarked = false;
	private names = 0;

	constructor(page: PDFPage, { resources, tags }: CanvasTools) {
		this.page = page;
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
		for (const { command, points } of path) {
			const [[x1, y1] = [0, 0], [x2, y2] = [0, 0], [x3, y3] = [0, 0]] = points;
			if (command === "M") this.add(moveTo(x1, y1));
			else if (command === "L") this.add(lineTo(x1, y1));
			else if (command === "C") this.add(appendBezierCurve(x1, y1, x2, y2, x3, y3));
			else this.add(closePath());
		}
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

	private addPattern(pattern: PDFDict): PDFName {
		const { Resources: resources } = this.page.node.normalizedEntries();
		const key = PDFName.of("Pattern");
		const { context } = this.page.doc;
		const patterns = resources.lookupMaybe(key, PDFDict) ?? context.obj({});
		resources.set(key, patterns);
		const name = PDFName.of(this.newName("Gradient"));
		patterns.set(name, context.register(pattern));
		return name;
	}

	private setGradient(
		gradient: NonNullable<Paint["gradient"]>,
		area: GradientArea,
		use: "fill" | "stroke",
	): void {
		const { context } = this.page.doc;
		if (isSeeThrough(gradient)) {
			this.setState(this.newName("Mask"), gradientMask(context, gradient, area));
		}
		const place = (matrix: Matrix) => joined(matrix, this.matrix);
		const name = this.addPattern(gradientPattern(context, gradient, area, place));
		const [space, paint] = PATTERN_OPERATORS[use];
		this.add(PDFOperator.of(space, [PDFName.of("Pattern")]), PDFOperator.of(paint, [name]));
	}

	private setPaint({ colour, gradient }: Paint, area: GradientArea, use: "fill" | "stroke"): void {
		if (gradient !== null && gradient.stops.length > 0) {
			this.setGradient(gradient, area, use);
			return;
		}
		const { hex, transparency } = colour ?? { hex: "#000000", transparency: 0 };
		this.setOpacity(transparency);
		const setColour = use === "fill" ? setFillingRgbColor : setStrokingRgbColor;
		this.add(setColour(...rgbOf(hex)));
	}

	/** Fills a path. A gradient runs across `area`. */
	fill(path: OutlinePath, paint: Paint, area: GradientArea): void {
		if (!isPainted(paint)) return;
		this.add(pushGraphicsState());
		this.setPaint(paint, area, "fill");
		this.trace(path);
		this.add(PDFOperator.of(PDFOperatorNames.FillEvenOdd), popGraphicsState());
	}

	/** Draws a line along a path. A gradient runs across `area`. */
	stroke(path: OutlinePath, paint: Paint, area: GradientArea, line: Stroke): void {
		if (!isPainted(paint) || line.width <= 0) return;
		this.add(pushGraphicsState());
		this.setPaint(paint, area, "stroke");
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

	/** Draws a rectangle's outline in one colour. */
	frame({ left, top, width, height }: Omit<GradientArea, "isPage">, hex: string, line: Stroke) {
		const paint: Paint = { colour: { hex, theme: null, transparency: 0 }, gradient: null };
		const area = { left, top, width, height, isPage: false };
		this.stroke(rectanglePath(left, top, width, height), paint, area, line);
	}

	/** Draws an image over a rectangle. */
	image(image: PDFImage, { left, top, width, height }: Omit<GradientArea, "isPage">): void {
		const name = PDFName.of(`Image${image.ref.objectNumber}`);
		this.page.node.setXObject(name, image.ref);
		this.add(
			pushGraphicsState(),
			concatTransformationMatrix(width, 0, 0, -height, left, top + height),
			drawObject(name),
			popGraphicsState(),
		);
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
			// Letters count up from their baseline.
			setTextMatrix(1, 0, 0, -1, x, y),
			showText(font.encodeText(text)),
			endText(),
			popGraphicsState(),
		);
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
