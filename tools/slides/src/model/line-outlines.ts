import { type PathPoint, Pen } from "./outline-path.ts";
import { type ShapeBox, type ShapeDrawing, stroked } from "./shape-outline.ts";

/** A line through points, which bends at a right angle at each but its ends. */
function connector(points: (box: ShapeBox) => readonly PathPoint[]): ShapeDrawing {
	return (box) => [stroked(new Pen().move(0, 0).line(...points(box), [box.w, box.h]))];
}

const straight = connector(() => []);

/** The corners of a connector that goes along to one place, up or down, and along again to `last`. */
function middleCorners({ w, h, offset }: ShapeBox, last: number): PathPoint[] {
	const [x, y] = [w * offset("adj1", 0.5), h * offset("adj2", 0.5)];
	return [
		[x, 0],
		[x, y],
		[last, y],
	];
}

/** The connectors with more bends, which files made elsewhere hold. A curved one of these is drawn with corners. */
const fourSided = connector((box) => middleCorners(box, box.w));

const fiveSided = connector((box) => {
	const last = box.w * box.offset("adj3", 0.5);
	return [...middleCorners(box, last), [last, box.h]];
});

/** The lines and connectors, by their a:prstGeom names. */
export const LINES = {
	line: straight,
	straightConnector1: straight,
	bentConnector2: connector(({ w }) => [[w, 0]]),
	bentConnector3: connector(({ w, h, offset }) => {
		const x = w * offset("adj1", 0.5);
		return [
			[x, 0],
			[x, h],
		];
	}),
	bentConnector4: fourSided,
	bentConnector5: fiveSided,
	curvedConnector2: ({ w, h }) => [
		stroked(new Pen().move(0, 0).curve([w / 2, 0], [w, h / 2], [w, h])),
	],
	curvedConnector3: ({ w, h, offset }) => {
		const x = w * offset("adj1", 0.5);
		const pen = new Pen()
			.move(0, 0)
			.curve([x / 2, 0], [x, h / 4], [x, h / 2])
			.curve([x, (h * 3) / 4], [(w + x) / 2, h], [w, h]);
		return [stroked(pen)];
	},
	curvedConnector4: fourSided,
	curvedConnector5: fiveSided,
} satisfies Record<string, ShapeDrawing>;
