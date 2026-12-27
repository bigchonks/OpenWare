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
import type { GradientArea, GradientSpan } from "./gradient-span.ts";
import type { Matrix } from "./matrix.ts";

type Stop = Gradient["stops"][number];

/** What a gradient gives at a stop: its colour, or how opaque it is there. */
type StopValue = (stop: Stop) => number[];

const colourAt: StopValue = ({ colour }) => [...rgbOf(colour.hex)];
const opacityAt: StopValue = ({ colour }) => [1 - colour.transparency / 100];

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
		Coords: [...coords],
		Function: stopFunction(context, stops, valueAt),
		Extend: [true, true],
	});
}

/** The pattern that paints a gradient where it runs. `place` takes a matrix to the page's own space. */
export function gradientPattern(
	context: PDFContext,
	gradient: Gradient,
	span: GradientSpan,
	place: (matrix: Matrix) => Matrix,
): PDFDict {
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
export function gradientMask(
	context: PDFContext,
	gradient: Gradient,
	span: GradientSpan,
	area: GradientArea,
): PDFDict {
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
