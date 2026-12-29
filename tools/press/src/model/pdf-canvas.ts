import {
	appendBezierCurve,
	clip,
	closePath,
	concatTransformationMatrix,
	endPath,
	lineTo,
	moveTo,
	type PDFDocument,
	PDFName,
	PDFOperator,
	PDFOperatorNames,
	type PDFPage,
	type PDFRef,
	popGraphicsState,
	pushGraphicsState,
	rectangle,
	setDashPattern,
	setFillingRgbColor,
	setLineWidth,
	setStrokingRgbColor,
	stroke,
} from "pdf-lib";
import { rgbOf } from "./colour-maths.ts";
import type { Gradient } from "./fill.ts";

/** How a drawing is moved, turned and scaled: a point x, y goes to a x + c y + e, b x + d y + f. */
export type Matrix = readonly [number, number, number, number, number, number];

export interface Corner {
	readonly left: number;
	readonly top: number;
}

/** A rectangle, in points from the top-left corner. */
export interface Area extends Corner {
	readonly width: number;
	readonly height: number;
}

/** What a shape is filled or a line is drawn with: a colour, or a gradient over the shape's area. */
export type Paint =
	| { readonly hex: string; readonly transparency?: number }
	| { readonly gradient: Gradient; readonly area: Area };

export interface LineLook {
	readonly paint: Paint;
	readonly width: number;
	/** The lengths of its dashes and gaps in turn, none for an unbroken line. */
	readonly dashes?: readonly number[];
}

type ResourceKind = "Font" | "XObject" | "ExtGState" | "Pattern";

/** The matrix that does what `first` does and then what `second` does. */
function both(first: Matrix, second: Matrix): Matrix {
	const [a, b, c, d, e, f] = first;
	const [g, h, i, j, k, l] = second;
	return [
		a * g + b * i,
		a * h + b * j,
		c * g + d * i,
		c * h + d * j,
		e * g + f * i + k,
		e * h + f * j + l,
	];
}

export function movedBy(x: number, y: number): Matrix {
	return [1, 0, 0, 1, x, y];
}

/** The matrix that turns a drawing clockwise by degrees round a point. */
export function turnedRound(degrees: number, x: number, y: number): Matrix {
	const angle = (degrees * Math.PI) / 180;
	const [sine, cosine] = [Math.sin(angle), Math.cos(angle)];
	return both(both(movedBy(-x, -y), [cosine, sine, -sine, cosine, 0, 0]), movedBy(x, y));
}

/** The matrix that puts the unit square on an area. */
function onto({ left, top, width, height }: Area): Matrix {
	return [width, 0, 0, height, left, top];
}

/** The operators of an SVG path that is written with the commands M, L, C and Z alone. */
function pathOperators(path: string): PDFOperator[] {
	return [...path.matchAll(/([MLCZ])([^MLCZ]*)/g)].map(([, command, written = ""]) => {
		const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = written.trim().split(/\s+/).map(Number);
		if (command === "M") return moveTo(a, b);
		if (command === "L") return lineTo(a, b);
		return command === "C" ? appendBezierCurve(a, b, c, d, e, f) : closePath();
	});
}

/** The operators that fill what was drawn, alone and with its outline. */
interface Filling {
	readonly alone: PDFOperatorNames;
	readonly outlined: PDFOperatorNames;
}

const WHOLE: Filling = {
	alone: PDFOperatorNames.FillNonZero,
	outlined: PDFOperatorNames.FillNonZeroAndStroke,
};
const HOLED: Filling = {
	alone: PDFOperatorNames.FillEvenOdd,
	outlined: PDFOperatorNames.FillEvenOddAndStroke,
};

/** The operator that paints what was drawn. */
function paintingOperator(isFilled: boolean, isOutlined: boolean, filling: Filling): PDFOperator {
	if (!isFilled) return stroke();
	return PDFOperator.of(isOutlined ? filling.outlined : filling.alone);
}

/** The part of its colour that a paint hides, from 0 to 1: of a gradient, that of its stops on average. */
function opacityOf(paint: Paint | undefined): number {
	if (paint === undefined) return 1;
	if ("hex" in paint) return 1 - (paint.transparency ?? 0) / 100;
	const { stops } = paint.gradient;
	const hidden = stops.reduce((total, { colour }) => total + colour.transparency, 0);
	return 1 - hidden / Math.max(1, stops.length) / 100;
}

/** Draws on a page of a PDF, in points from its top-left corner down and to the right. */
export class Canvas {
	readonly page: PDFPage;
	private readonly pdf: PDFDocument;
	private readonly operators: PDFOperator[] = [];
	private readonly resources = new Map<ResourceKind, Map<PDFRef, string>>();
	private readonly opacities = new Map<string, PDFRef>();
	private matrix: Matrix;

	constructor(pdf: PDFDocument, width: number, height: number) {
		this.pdf = pdf;
		this.page = pdf.addPage([width, height]);
		this.matrix = [1, 0, 0, 1, 0, 0];
		this.transform([1, 0, 0, -1, 0, height]);
	}

	push(...operators: readonly PDFOperator[]): void {
		this.operators.push(...operators);
	}

	/** Draws something between an operator that starts marked content and one that ends it, and leaves both out where nothing is drawn. Returns whether anything is. */
	marked(start: PDFOperator, draw: () => void): boolean {
		this.operators.push(start);
		const { length } = this.operators;
		draw();
		const isDrawn = this.operators.length > length;
		if (isDrawn) this.push(PDFOperator.of(PDFOperatorNames.EndMarkedContent));
		else this.operators.pop();
		return isDrawn;
	}

	/** The name that the page's drawing calls a font, a picture or the like by. */
	nameOf(kind: ResourceKind, resource: PDFRef): string {
		const names = this.resources.get(kind) ?? new Map<PDFRef, string>();
		this.resources.set(kind, names);
		const name = names.get(resource) ?? `${kind}${names.size + 1}`;
		names.set(resource, name);
		return name;
	}

	/** Draws something moved, turned or scaled by a matrix. */
	within(matrix: Matrix, draw: () => void): void {
		const before = this.matrix;
		this.push(pushGraphicsState());
		this.transform(matrix);
		draw();
		this.push(popGraphicsState());
		this.matrix = before;
	}

	/** Draws something without what is outside an area. */
	clipped({ left, top, width, height }: Area, draw: () => void): void {
		this.push(pushGraphicsState(), rectangle(left, top, width, height), clip(), endPath());
		draw();
		this.push(popGraphicsState());
	}

	/** Draws something without what is outside an SVG path, which is written as for `path`. */
	withinPath(path: string, draw: () => void): void {
		const cut = PDFOperator.of(PDFOperatorNames.ClipEvenOdd);
		this.push(pushGraphicsState(), ...pathOperators(path), cut, endPath());
		draw();
		this.push(popGraphicsState());
	}

	/** Draws something that lets what is behind it through, `opacity` being the part of it that shows. */
	faded(opacity: number, draw: () => void): void {
		this.push(pushGraphicsState());
		this.useOpacity(opacity, opacity);
		draw();
		this.push(popGraphicsState());
	}

	/** Tells where the points of what is drawn now are on the page as PDF counts, from its bottom-left corner. */
	placing(): (x: number, y: number) => readonly [number, number] {
		const [a, b, c, d, e, f] = this.matrix;
		return (x, y) => [a * x + c * y + e, b * x + d * y + f];
	}

	fillArea({ left, top, width, height }: Area, paint: Paint): void {
		this.painted(paint, undefined, () => [rectangle(left, top, width, height)]);
	}

	/** Draws a straight line between two points. */
	line(from: Corner, to: Corner, look: LineLook): void {
		this.painted(undefined, look, () => [moveTo(from.left, from.top), lineTo(to.left, to.top)]);
	}

	/** Draws an SVG path that is written with the commands M, L, C and Z alone. A path inside another is a hole in its fill. */
	path(path: string, filled: Paint | undefined, outline: LineLook | undefined): void {
		this.painted(filled, outline, () => pathOperators(path), HOLED);
	}

	/** Draws a picture over an area. */
	image(image: PDFRef, area: Area): void {
		const { left, top, width, height } = area;
		this.within([width, 0, 0, -height, left, top + height], () => {
			const name = PDFName.of(this.nameOf("XObject", image));
			this.push(PDFOperator.of(PDFOperatorNames.DrawObject, [name]));
		});
	}

	/** Writes what was drawn to the page. */
	finish(): void {
		const { context } = this.pdf;
		const resources = Object.fromEntries(
			[...this.resources].map(([kind, names]) => [
				kind,
				Object.fromEntries([...names].map(([resource, name]) => [name, resource])),
			]),
		);
		const contents = context.register(context.contentStream(this.operators));
		this.page.node.set(PDFName.of("Contents"), contents);
		this.page.node.set(PDFName.of("Resources"), context.obj(resources));
	}

	private transform(matrix: Matrix): void {
		this.push(concatTransformationMatrix(...matrix));
		this.matrix = both(matrix, this.matrix);
	}

	private painted(
		filled: Paint | undefined,
		outline: LineLook | undefined,
		outlineOf: () => PDFOperator[],
		filling = WHOLE,
	): void {
		if (filled === undefined && outline === undefined) return;
		this.push(pushGraphicsState());
		this.useOpacity(opacityOf(filled), opacityOf(outline?.paint));
		if (filled !== undefined) this.usePaint(filled, "fill");
		if (outline !== undefined) {
			this.usePaint(outline.paint, "stroke");
			this.push(setLineWidth(outline.width), setDashPattern([...(outline.dashes ?? [])], 0));
		}
		const last = paintingOperator(filled !== undefined, outline !== undefined, filling);
		this.push(...outlineOf(), last, popGraphicsState());
	}

	private usePaint(paint: Paint, use: "fill" | "stroke"): void {
		if ("hex" in paint) {
			const colour = use === "fill" ? setFillingRgbColor : setStrokingRgbColor;
			this.push(colour(...rgbOf(paint.hex)));
			return;
		}
		const names =
			use === "fill"
				? [PDFOperatorNames.NonStrokingColorspace, PDFOperatorNames.NonStrokingColorN]
				: [PDFOperatorNames.StrokingColorspace, PDFOperatorNames.StrokingColorN];
		const pattern = this.nameOf("Pattern", this.gradientPattern(paint.gradient, paint.area));
		const [space, colour] = names;
		if (space !== undefined) this.push(PDFOperator.of(space, [PDFName.of("Pattern")]));
		if (colour !== undefined) this.push(PDFOperator.of(colour, [PDFName.of(pattern)]));
	}

	private useOpacity(filled: number, outlined: number): void {
		if (filled === 1 && outlined === 1) return;
		const key = `${filled} ${outlined}`;
		const known = this.opacities.get(key);
		const state =
			known ??
			this.pdf.context.register(
				this.pdf.context.obj({ Type: "ExtGState", ca: filled, CA: outlined }),
			);
		this.opacities.set(key, state);
		const name = PDFName.of(this.nameOf("ExtGState", state));
		this.push(PDFOperator.of(PDFOperatorNames.SetGraphicsStateParams, [name]));
	}

	/** A gradient as a pattern, which is placed on the page whatever the drawing is transformed by. */
	private gradientPattern({ stops, angle }: Gradient, area: Area): PDFRef {
		const { context } = this.pdf;
		const placed = both(onto(area), this.matrix);
		const matrix = angle === null ? placed : both(turnedRound(angle, 0.5, 0.5), placed);
		const shading = {
			ColorSpace: "DeviceRGB",
			ShadingType: angle === null ? 3 : 2,
			Coords: angle === null ? [0.5, 0.5, 0, 0.5, 0.5, 0.71] : [0, 0, 1, 0],
			Extend: [true, true],
			Function: this.gradientFunction(stops),
		};
		return context.register(
			context.obj({ Type: "Pattern", PatternType: 2, Matrix: [...matrix], Shading: shading }),
		);
	}

	/** The colours of a gradient between its stops, from 0 to 1. */
	private gradientFunction(stops: Gradient["stops"]) {
		const colours = stops.map(({ colour }) => [...rgbOf(colour.hex)]);
		const last = colours.length - 1;
		const between = (at: number) => ({
			FunctionType: 2,
			Domain: [0, 1],
			C0: colours[at] ?? [0, 0, 0],
			C1: colours[at + 1] ?? colours[at] ?? [0, 0, 0],
			N: 1,
		});
		const places = [0, ...stops.map(({ position }) => Math.min(1, Math.max(0, position))), 1];
		const first = { ...between(0), C1: colours[0] ?? [0, 0, 0] };
		return {
			FunctionType: 3,
			Domain: [0, 1],
			Functions: [first, ...stops.slice(0, -1).map((_, at) => between(at)), between(last)],
			Bounds: places.slice(1, -1),
			Encode: places.slice(1).flatMap(() => [0, 1]),
		};
	}
}
