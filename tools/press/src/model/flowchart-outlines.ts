import { diamond, ellipse, triangle } from "./basic-outlines.ts";
import { corneredPen, RECTANGLES, round, USUAL_CORNER } from "./corner-outlines.ts";
import { type PathPoint, Pen } from "./outline-path.ts";
import { arc, followPath, type GridPath } from "./path-steps.ts";
import {
	ellipseAngle,
	gridShape,
	type ShapeDrawing,
	stroked,
	upended,
	whole,
} from "./shape-outline.ts";

/** A flowchart shape with its edge on a grid of `across` by `down` units over its frame, and a line inside it. */
function flowchart(
	[across, down]: readonly [number, number],
	edge: GridPath,
	inside?: GridPath,
): ShapeDrawing {
	return ({ w, h }) => {
		const pen = () => new Pen(w / across, h / down);
		const parts = [whole(followPath(pen(), edge).close())];
		return inside === undefined ? parts : [...parts, stroked(followPath(pen(), inside))];
	};
}

/** A sheet of paper with a wavy bottom edge. */
const documentSheet: ShapeDrawing = ({ w, h }) => {
	const pen = new Pen(w / 21_600, h / 21_600)
		.move(0, 0)
		.line([21_600, 0], [21_600, 17_322])
		.curve([10_800, 17_322], [10_800, 23_922], [0, 20_172]);
	return [whole(pen.close())];
};

/** Another shape with lines from side to side of a grid of `units` over it. */
function crossed(
	draw: ShapeDrawing,
	units: number,
	lines: readonly (readonly [PathPoint, PathPoint])[],
): ShapeDrawing {
	return (box) => {
		const pen = new Pen(box.w / units, box.h / units);
		for (const [from, to] of lines) pen.move(...from).line(to);
		return [...draw(box), stroked(pen)];
	};
}

/** Where the diagonals of a frame of 1,000 units cross the ellipse in it. */
const [NEAR, FAR] = [146, 854];

const multidocument: ShapeDrawing = ({ w, h }) => {
	const pen = () => new Pen(w / 21_600, h / 21_600);
	const back = pen()
		.move(2972, 1815)
		.line([2972, 0], [21_600, 0], [21_600, 14_392])
		.curve([20_800, 14_392], [20_000, 14_467], [20_000, 14_467])
		.line([20_000, 1815]);
	const middle = pen()
		.move(1532, 3675)
		.line([1532, 1815], [20_000, 1815], [20_000, 16_252])
		.curve([19_298, 16_252], [18_595, 16_352], [18_595, 16_352])
		.line([18_595, 3675]);
	const front = pen()
		.move(0, 20_782)
		.curve([9298, 23_542], [9298, 18_022], [18_595, 18_022])
		.line([18_595, 3675], [0, 3675]);
	return [back, middle, front].map((each) => whole(each.close()));
};

const magneticTape: ShapeDrawing = ({ w, h }) => {
	const end = ellipseAngle((Math.atan2(h, w) * 180) / Math.PI, w / 2, h / 2);
	const pen = new Pen()
		.move(w / 2, h)
		.arc(w / 2, h / 2, 90, 270 + end)
		.line([w, h * 0.8536], [w, h]);
	return [whole(pen.close())];
};

/** The flowchart shapes of the gallery, by their a:prstGeom names. */
export const FLOWCHART_SHAPES = {
	flowChartProcess: RECTANGLES.rect,
	flowChartAlternateProcess: (box) => [
		whole(corneredPen(box, Array(4).fill(round(box.s * USUAL_CORNER)))),
	],
	flowChartDecision: diamond,
	flowChartInputOutput: gridShape(
		[
			[0, 5],
			[1, 0],
			[5, 0],
			[4, 5],
		],
		5,
	),
	flowChartPredefinedProcess: crossed(RECTANGLES.rect, 8, [
		[
			[1, 0],
			[1, 8],
		],
		[
			[7, 0],
			[7, 8],
		],
	]),
	flowChartInternalStorage: crossed(RECTANGLES.rect, 8, [
		[
			[1, 0],
			[1, 8],
		],
		[
			[0, 1],
			[8, 1],
		],
	]),
	flowChartDocument: documentSheet,
	flowChartMultidocument: multidocument,
	flowChartTerminator: flowchart(
		[21_600, 2],
		[[3475, 0], [18_125, 0], arc(3475, 1, 270, 180), [3475, 2], arc(3475, 1, 90, 180)],
	),
	flowChartPreparation: gridShape(
		[
			[0, 5],
			[2, 0],
			[8, 0],
			[10, 5],
			[8, 10],
			[2, 10],
		],
		10,
	),
	flowChartManualInput: gridShape(
		[
			[0, 1],
			[5, 0],
			[5, 5],
			[0, 5],
		],
		5,
	),
	flowChartManualOperation: gridShape(
		[
			[0, 0],
			[5, 0],
			[4, 5],
			[1, 5],
		],
		5,
	),
	flowChartConnector: ellipse,
	flowChartOffpageConnector: gridShape(
		[
			[0, 0],
			[10, 0],
			[10, 8],
			[5, 10],
			[0, 8],
		],
		10,
	),
	flowChartPunchedCard: gridShape(
		[
			[0, 1],
			[1, 0],
			[5, 0],
			[5, 5],
			[0, 5],
		],
		5,
	),
	flowChartPunchedTape: flowchart(
		[4, 20],
		[
			[0, 2],
			arc(1, 2, 180, -180),
			arc(1, 2, 180, 180),
			[4, 18],
			arc(1, 2, 0, -180),
			arc(1, 2, 0, 180),
		],
	),
	flowChartSummingJunction: crossed(ellipse, 1000, [
		[
			[NEAR, NEAR],
			[FAR, FAR],
		],
		[
			[FAR, NEAR],
			[NEAR, FAR],
		],
	]),
	flowChartOr: crossed(ellipse, 2, [
		[
			[1, 0],
			[1, 2],
		],
		[
			[0, 1],
			[2, 1],
		],
	]),
	flowChartCollate: gridShape(
		[
			[0, 0],
			[2, 0],
			[1, 1],
			[2, 2],
			[0, 2],
			[1, 1],
		],
		2,
	),
	flowChartSort: crossed(diamond, 2, [
		[
			[0, 1],
			[2, 1],
		],
	]),
	flowChartExtract: triangle,
	flowChartMerge: upended(triangle),
	flowChartOnlineStorage: flowchart(
		[6, 2],
		[[1, 0], [6, 0], arc(1, 1, 270, -180), [1, 2], arc(1, 1, 90, 180)],
	),
	flowChartDelay: flowchart([2, 2], [[0, 0], [1, 0], arc(1, 1, 270, 180), [0, 2]]),
	flowChartMagneticTape: magneticTape,
	flowChartMagneticDisk: flowchart(
		[2, 6],
		[[0, 1], arc(1, 1, 180, 180), [2, 5], arc(1, 1, 0, 180)],
		[[2, 1], arc(1, 1, 0, 180)],
	),
	flowChartMagneticDrum: flowchart(
		[6, 2],
		[[1, 0], [5, 0], arc(1, 1, 270, 180), [1, 2], arc(1, 1, 90, 180)],
		[[5, 2], arc(1, 1, 90, 180)],
	),
	flowChartDisplay: flowchart([6, 2], [[0, 1], [1, 0], [5, 0], arc(1, 1, 270, 180), [1, 2]]),
} satisfies Record<string, ShapeDrawing>;
