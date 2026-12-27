import {
	type AdjustHandle,
	mirroredHandles,
	type ShapeHandles,
	upTo,
	WHOLE_TURN,
} from "./adjust-handle.ts";
import { USUAL_CORNER } from "./corner-outlines.ts";
import type { PathPoint } from "./outline-path.ts";
import { ellipseAngle, ellipsePoint, type ShapeBox } from "./shape-outline.ts";

/** A handle on the top edge as far from its left end as a corner reaches. */
function leftCorner({ s, share }: ShapeBox, name: string, usual = USUAL_CORNER): AdjustHandle {
	return { at: [s * share(name, usual, 0.5), 0], across: upTo(name, 0.5) };
}

/** A handle on an edge, the top one unless given, as far from its right end as a corner reaches. */
function rightCorner(
	{ w, s, share }: ShapeBox,
	name: string,
	usual = USUAL_CORNER,
	y = 0,
): AdjustHandle {
	return { at: [w - s * share(name, usual, 0.5), y], across: upTo(name, 0.5) };
}

const fourCorners: ShapeHandles = (box) => [leftCorner(box, "adj")];
const oneCorner: ShapeHandles = (box) => [rightCorner(box, "adj")];
const sideCorners: ShapeHandles = (box) => [
	rightCorner(box, "adj1"),
	rightCorner(box, "adj2", 0, box.h),
];

/** Two pairs of corners across from each other. */
function diagonalCorners(first: number, second: number): ShapeHandles {
	return (box) => [leftCorner(box, "adj1", first), rightCorner(box, "adj2", second)];
}

/** Handles at the ends of a part of the frame's ellipse, by the angles of two adjustments. */
function partEnds(usualStart: number, usualEnd: number): ShapeHandles {
	return ({ w, h, angle }) => {
		const middle: PathPoint = [w / 2, h / 2];
		const end = (name: string, usual: number): AdjustHandle => ({
			at: ellipsePoint(middle, middle, ellipseAngle(angle(name, usual), ...middle)),
			turn: upTo(name, WHOLE_TURN),
		});
		return [end("adj1", usualStart), end("adj2", usualEnd)];
	};
}

const blockArc: ShapeHandles = (box) => {
	const { w, h, s, share, angle } = box;
	const [start] = partEnds(180, 0)(box);
	const thickness = s * share("adj3", 0.25, 0.5);
	const inner: PathPoint = [w / 2 - thickness, h / 2 - thickness];
	const end = ellipseAngle(angle("adj2", 0), w / 2, h / 2);
	return [
		...(start === undefined ? [] : [start]),
		{
			at: ellipsePoint([w / 2, h / 2], inner, end),
			turn: upTo("adj2", WHOLE_TURN),
			away: upTo("adj3", 0.5),
		},
	];
};

/** A handle on the top edge at the corner of a side that leans. */
function leaning(most: (box: ShapeBox) => number): ShapeHandles {
	return (box) => {
		const reach = most(box);
		return [{ at: [box.s * box.share("adj", 0.25, reach), 0], across: upTo("adj", reach) }];
	};
}

/** A handle on the middle line at the inner edge of a ring. */
function ringEdge(usual: number): ShapeHandles {
	return ({ h, s, share }) => [
		{ at: [s * share("adj", usual, 0.5), h / 2], across: upTo("adj", 0.5) },
	];
}

const halfFrame: ShapeHandles = ({ w, h, s, share }) => {
	const left = s * share("adj2", 0.33333, w / s);
	const most = (h - (h * left) / w) / s;
	return [
		{ at: [0, s * share("adj1", 0.33333, most)], down: upTo("adj1", most) },
		{ at: [left, 0], across: upTo("adj2", w / s) },
	];
};

const smileyFace: ShapeHandles = ({ w, h, offset }) => {
	const most = 0.04653;
	const smile = Math.min(most, Math.max(-most, offset("adj", most)));
	return [{ at: [w / 2, h * (16_515 / 21_600 + smile)], down: upTo("adj", most, -most) }];
};

const leftBracket: ShapeHandles = ({ h, s, share }) => {
	const most = h / 2 / s;
	return [{ at: [0, s * share("adj", 0.08333, most)], down: upTo("adj", most) }];
};

const leftBrace: ShapeHandles = ({ w, h, s, share }) => {
	const middle = share("adj2", 0.5);
	const most = (Math.min(middle, 1 - middle) * h) / 2 / s;
	return [
		{ at: [w / 2, s * share("adj1", 0.08333, most)], down: upTo("adj1", most) },
		{ at: [0, h * middle], down: upTo("adj2", 1) },
	];
};

/** The handles of the gallery's rectangles and basic shapes that have adjustments, by their a:prstGeom names. */
export const BASIC_HANDLES = {
	roundRect: fourCorners,
	snip1Rect: oneCorner,
	snip2SameRect: sideCorners,
	snip2DiagRect: diagonalCorners(0, USUAL_CORNER),
	snipRoundRect: diagonalCorners(USUAL_CORNER, USUAL_CORNER),
	round1Rect: oneCorner,
	round2SameRect: sideCorners,
	round2DiagRect: diagonalCorners(USUAL_CORNER, 0),
	triangle: ({ w, share }) => [{ at: [w * share("adj", 0.5), 0], across: upTo("adj", 1) }],
	parallelogram: leaning(({ w, s }) => w / s),
	trapezoid: leaning(({ w, s }) => w / 2 / s),
	hexagon: leaning(({ w, s }) => w / 2 / s),
	octagon: (box) => [leftCorner(box, "adj", 0.29289)],
	pie: partEnds(0, 270),
	chord: partEnds(45, 270),
	arc: partEnds(270, 0),
	blockArc,
	teardrop: ({ w, h, share }) => {
		const reach = share("adj", 1, 2);
		return [{ at: [(w / 2) * (1 + reach), (h / 2) * (1 - reach)], across: upTo("adj", 2) }];
	},
	frame: (box) => [leftCorner(box, "adj1", 0.125)],
	halfFrame,
	corner: ({ w, h, s, share }) => [
		{ at: [0, h - s * share("adj1", 0.5, h / s)], down: upTo("adj1", h / s) },
		{ at: [s * share("adj2", 0.5, w / s), 0], across: upTo("adj2", w / s) },
	],
	diagStripe: ({ h, share }) => [{ at: [0, h * share("adj", 0.5)], down: upTo("adj", 1) }],
	plus: (box) => [leftCorner(box, "adj", 0.25)],
	plaque: fourCorners,
	can: ({ w, h, s, share }) => {
		const most = h / 2 / s;
		return [{ at: [w / 2, s * share("adj", 0.25, most)], down: upTo("adj", most) }];
	},
	cube: ({ s, share }) => [{ at: [0, s * share("adj", 0.25)], down: upTo("adj", 1) }],
	bevel: (box) => [leftCorner(box, "adj", 0.125)],
	donut: ringEdge(0.25),
	noSmoking: ringEdge(0.1875),
	foldedCorner: (box) => [rightCorner(box, "adj", USUAL_CORNER, box.h)],
	smileyFace,
	sun: ({ w, h, share }) => {
		const ray = Math.max(0.125, share("adj", 0.25, 0.46875));
		return [{ at: [w * ray, h / 2], across: upTo("adj", 0.46875, 0.125) }];
	},
	moon: ({ w, h, share }) => [
		{ at: [w * share("adj", 0.5, 0.875), h / 2], across: upTo("adj", 0.875) },
	],
	bracketPair: ({ s, share }) => [
		{ at: [0, s * share("adj", USUAL_CORNER, 0.5)], down: upTo("adj", 0.5) },
	],
	bracePair: ({ s, share }) => [
		{ at: [0, s * share("adj", 0.08333, 0.25)], down: upTo("adj", 0.25) },
	],
	leftBracket,
	rightBracket: mirroredHandles(leftBracket),
	leftBrace,
	rightBrace: mirroredHandles(leftBrace),
} satisfies Record<string, ShapeHandles>;
