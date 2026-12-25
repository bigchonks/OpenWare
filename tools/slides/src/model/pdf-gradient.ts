import {
	concatTransformationMatrix,
	type PDFContext,
	type PDFDict,
	PDFName,
	PDFOperator,
	PDFOperatorNames,
} from "pdf-lib";
import { rgbOf } from "./colour-maths.ts";
import type { Gradient } from "./fill.ts";
import type { Matrix } from "./matrix.ts";

/** Where a gradient is drawn: inside of a shape, or over a whole page, whose corners it then reaches at any angle. */
export interface GradientArea {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	readonly isPage: boolean;
}

/** The places that a gradient runs between, in the space that a matrix takes to its area. */
export interface GradientSpan {
	readonly matrix: Matrix;
	/** Two points, each with its radius for a gradient that spreads from the centre. */
	readonly coords: number[];
}

type Stop = Gradient["stops"][number];

/** What a gradient gives at a stop: its colour, or how opaque it is there. */
type StopValue = (stop: Stop) => number[];

const colourAt: StopValue = ({ colour }) => [...rgbOf(colour.hex)];
const opacityAt: StopValue = ({ colour }) => [1 - colour.transparency / 100];

/** The shortest side that a gradient is drawn across. */
const LEAST_SIDE = 0.001;

/** How far from the centre a spreading gradient ends, as a share of the area's sides: at its corners. */
const CORNER = Math.SQRT1_2;

/** The square of one unit that an area is, so that a gradient's angle is one in the area's own proportions. */
function unitSquare({ left, top, width, height }: GradientArea): Matrix {
	return [Math.max(width, LEAST_SIDE), 0, 0, Math.max(height, LEAST_SIDE), left, top];
}

/** Where a gradient over an area runs. */
export function gradientSpan({ angle }: Gradient, area: GradientArea): GradientSpan {
	if (angle === null) return { matrix: unitSquare(area), coords: [0.5, 0.5, 0, 0.5, 0.5, CORNER] };
	const radians = (angle * Math.PI) / 180;
	const [across, down] = [Math.cos(radians), Math.sin(radians)];
	if (!area.isPage) {
		const [x, y] = [across / 2, down / 2];
		return { matrix: unitSquare(area), coords: [0.5 - x, 0.5 - y, 0.5 + x, 0.5 + y] };
	}
	const [x, y] = [area.left + area.width / 2, area.top + area.height / 2];
	const reach = (Math.abs(area.width * across) + Math.abs(area.height * down)) / 2;
	const coords = [x - across * reach, y - down * reach, x + across * reach, y + down * reach];
	return { matrix: [1, 0, 0, 1, 0, 0], coords };
}

/** The function that runs through the values of a gradient's stops, from 0 to 1. */
function stopFunction(context: PDFContext, stops: readonly Stop[], valueAt: StopValue): PDFDict {
	const places = [
		...stops.slice(0, 1).map((stop) => ({ ...stop, position: 0 })),
		...stops,
		...stops.slice(-1).map((stop) => ({ ...stop, position: 1 })),
	];
	// Two stops at one place make an edge, with nothing between them.
	const stretches = places.slice(1).flatMap((end, index) => {
		const start = places[index];
		return start === undefined || end.position <= start.position ? [] : [{ start, end }];
	});
	return context.obj({
		FunctionType: 3,
		Domain: [0, 1],
		Functions: stretches.map(({ start, end }) => ({
			FunctionType: 2,
			Domain: [0, 1],
			C0: valueAt(start),
			C1: valueAt(end),
			N: 1,
		})),
		Bounds: stretches.slice(1).map(({ start }) => start.position),
		Encode: stretches.flatMap(() => [0, 1]),
	});
}

function shadingOf(
	context: PDFContext,
	{ stops }: Gradient,
	{ coords }: GradientSpan,
	{ space, valueAt }: { space: "DeviceRGB" | "DeviceGray"; valueAt: StopValue },
): PDFDict {
	return context.obj({
		ShadingType: coords.length === 4 ? 2 : 3,
		ColorSpace: space,
		Coords: coords,
		Function: stopFunction(context, stops, valueAt),
		Extend: [true, true],
	});
}

/** The pattern that paints a gradient over an area, and the matrix of the space that the area is in, for the pattern's own to follow. */
export function gradientPattern(
	context: PDFContext,
	gradient: Gradient,
	area: GradientArea,
	place: (matrix: Matrix) => Matrix,
): PDFDict {
	const span = gradientSpan(gradient, area);
	return context.obj({
		Type: "Pattern",
		PatternType: 2,
		Matrix: [...place(span.matrix)],
		Shading: shadingOf(context, gradient, span, { space: "DeviceRGB", valueAt: colourAt }),
	});
}

/** Whether a gradient lets through what is behind it somewhere. */
export function isSeeThrough({ stops }: Gradient): boolean {
	return stops.some(({ colour }) => colour.transparency > 0);
}

/** The graphics state that lets through what a gradient over an area does, where it does. */
export function gradientMask(context: PDFContext, gradient: Gradient, area: GradientArea): PDFDict {
	const span = gradientSpan(gradient, area);
	const shading = shadingOf(context, gradient, span, { space: "DeviceGray", valueAt: opacityAt });
	const operators = [
		concatTransformationMatrix(...span.matrix),
		PDFOperator.of(PDFOperatorNames.ShadingFill, [PDFName.of("Opacity")]),
	];
	const { left, top, width, height } = area;
	const margin = width + height + 100;
	const form = context.formXObject(operators, {
		BBox: [left - margin, top - margin, left + width + margin, top + height + margin],
		Group: { S: "Transparency", CS: "DeviceGray" },
		Resources: { Shading: { Opacity: shading } },
	});
	const mask = { Type: "Mask", S: "Luminosity", G: context.register(form) };
	return context.obj({ Type: "ExtGState", SMask: mask });
}
