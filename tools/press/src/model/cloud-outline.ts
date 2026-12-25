import { Pen } from "./outline-path.ts";
import { ellipseAngle, type ShapeDrawing, stroked, turnBetween, whole } from "./shape-outline.ts";

/** An arc of the cloud: the radii of its ellipse, where the arc starts and how far it goes, in degrees as its centre sees them. */
type CloudArc = readonly [across: number, down: number, start: number, sweep: number];

/** The cloud's units across and down its frame. */
const UNITS = 43_200;

/** The puffs around the cloud, clockwise from its left side. */
const PUFFS: readonly CloudArc[] = [
	[6753, 9190, -190.49, 123.78],
	[5333, 7267, -144.1, 89.95],
	[4365, 5945, -145.81, 99.72],
	[4857, 6595, -130.99, 117.24],
	[5333, 7273, -78.71, 109.03],
	[6775, 9220, -46.27, 130.27],
	[5785, 7867, 0.63, 114.03],
	[6752, 9215, 22.45, 115.17],
	[7720, 10_543, 66.24, 75.71],
	[4360, 5918, -274.94, 146.74],
	[4345, 5945, -246.83, 152.52],
];

/** The short lines inside the cloud that carry its puffs on: where each starts, and its arc. */
const CREASES: readonly (readonly [x: number, y: number, arc: CloudArc])[] = [
	[4693, 26_177, [4345, 5945, 86.74, 26.43]],
	[6928, 34_899, [4360, 5918, 73.61, 11.45]],
	[16_478, 39_090, [6752, 9215, 137.62, 14.08]],
	[28_827, 34_751, [6752, 9215, 6.45, 16]],
	[34_129, 22_954, [5785, 7867, -70.29, 70.92]],
	[41_798, 15_354, [5333, 7273, 30.32, 27.75]],
	[38_324, 5426, [4857, 6595, -13.74, 14.86]],
	[29_078, 3952, [4857, 6595, -149.18, 18.2]],
	[22_141, 4720, [4365, 5945, -163.49, 17.69]],
	[14_000, 5192, [6753, 9190, -66.71, 12.32]],
	[4127, 15_789, [6753, 9190, 157.65, 11.86]],
];

function drawArc(pen: Pen, [across, down, start, sweep]: CloudArc): void {
	const from = ellipseAngle(start, across, down);
	const to = ellipseAngle(start + sweep, across, down);
	pen.arc(across, down, from, turnBetween(from, to));
}

/** A cloud as large as its frame. */
export const cloud: ShapeDrawing = ({ w, h }) => {
	const pen = () => new Pen(w / UNITS, h / UNITS);
	const edge = pen().move(3900, 14_370);
	for (const arc of PUFFS) drawArc(edge, arc);
	const creases = pen();
	for (const [x, y, arc] of CREASES) drawArc(creases.move(x, y), arc);
	return [whole(edge.close()), stroked(creases)];
};
