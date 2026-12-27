import {
	type AdjustHandle,
	type ShapeHandles,
	transposedHandles,
	upendedHandles,
	upTo,
} from "./adjust-handle.ts";
import { equalBars, multiplyArm } from "./equation-outlines.ts";
import type { PathPoint } from "./outline-path.ts";
import type { ShapeBox } from "./shape-outline.ts";
import { innerPoints, STAR_RINGS } from "./star-outlines.ts";

/** How far a callout's tip may lie from its frame, in times the frame's sides: as far as files can tell. */
const FARTHEST = 21_474;

/** The handle at the first of a star's inner points. */
function starHandles(star: (typeof STAR_RINGS)[keyof typeof STAR_RINGS]): ShapeHandles {
	return (box) => {
		const [at] = innerPoints(box, star);
		return at === undefined ? [] : [{ at, down: upTo("adj", 0.5) }];
	};
}

const STAR_HANDLES = Object.fromEntries(
	Object.entries(STAR_RINGS).map(([name, star]) => [name, starHandles(star)]),
);

/** The handles of a ribbon's middle: at the bottom edge, by how far its ends hang down, and at its left end. */
function ribbonMiddle({ w, share }: ShapeBox, height: number, usualDrop: number): AdjustHandle[] {
	const drop = height * share("adj1", usualDrop, 0.33333);
	const width = Math.max(0.25, share("adj2", 0.5, 0.75));
	return [
		{ at: [w / 2, height - drop], down: upTo("adj1", 0.33333) },
		{ at: [(w * (1 - width)) / 2, 0], across: upTo("adj2", 0.75, 0.25) },
	];
}

const risingRibbon: ShapeHandles = (box) => ribbonMiddle(box, box.h, 0.16667);

const risingCurvedRibbon: ShapeHandles = (box) => {
	const { h, share } = box;
	const drop = share("adj1", 0.25, 0.33333);
	const rise = h * share("adj3", 0.125, drop);
	return [
		...ribbonMiddle(box, h - rise, 0.25),
		{ at: [0, (h - rise) * drop + rise], down: upTo("adj3", drop) },
	];
};

const horizontalScroll: ShapeHandles = ({ s, share }) => [
	{ at: [s * share("adj", 0.125, 0.25), 0], across: upTo("adj", 0.25) },
];

function wave(usual: number, most: number): ShapeHandles {
	return ({ w, h, share, offset }) => {
		const lean = w * Math.min(0.1, Math.max(-0.1, offset("adj2", 0)));
		return [
			{ at: [Math.max(0, -lean), h * share("adj1", usual, most)], down: upTo("adj1", most) },
			{ at: [w / 2 + lean, h], across: upTo("adj2", 0.1, -0.1) },
		];
	};
}

/** A handle at the tip of a bubble's tail. */
const bubbleTip: ShapeHandles = ({ w, h, offset }) => [
	{
		at: [w * (0.5 + offset("adj1", -0.20833)), h * (0.5 + offset("adj2", 0.625))],
		across: upTo("adj1", FARTHEST, -FARTHEST),
		down: upTo("adj2", FARTHEST, -FARTHEST),
	},
];

/** A handle at each point of a callout's line, whose usual places are given across and down. */
function linePoints(...usual: readonly PathPoint[]): ShapeHandles {
	return ({ w, h, offset }) =>
		usual.map(([across, down], index) => {
			const [downName, acrossName] = [`adj${index * 2 + 1}`, `adj${index * 2 + 2}`];
			return {
				at: [w * offset(acrossName, across), h * offset(downName, down)],
				across: upTo(acrossName, FARTHEST, -FARTHEST),
				down: upTo(downName, FARTHEST, -FARTHEST),
			};
		});
}

const straightLine = linePoints([-0.08333, 0.1875], [-0.38333, 1.125]);
const bentLine = linePoints([-0.08333, 0.1875], [-0.16667, 0.1875], [-0.46667, 1.125]);
const doubleBentLine = linePoints(
	[-0.08333, 0.1875],
	[-0.16667, 0.1875],
	[-0.16667, 1],
	[-0.08333, 1.12963],
);

const mathMultiply: ShapeHandles = (box) => {
	const [x, y] = multiplyArm(box).upper;
	return [{ at: [box.w / 2 + x, box.h / 2 + y], down: upTo("adj1", 0.51965) }];
};

const mathDivide: ShapeHandles = ({ w, h, share }) => {
	const bar = share("adj1", 0.2352, 0.36745);
	const mostDot = Math.min((0.7349 - bar) / 4, (0.36745 * w) / h);
	const dot = Math.max(0.01, share("adj3", 0.1176, mostDot));
	const mostGap = Math.max(0, 0.7349 - 4 * dot - bar);
	const gap = share("adj2", 0.0588, mostGap);
	return [
		{ at: [0, h * (0.5 - bar / 2)], down: upTo("adj1", 0.36745) },
		{ at: [w, h * (0.5 - bar / 2 - gap)], down: upTo("adj2", mostGap) },
		{ at: [w / 2 + h * dot, 0], across: upTo("adj3", mostDot, 0.01) },
	];
};

/** The handles of the two bars of an equals sign: at the upper one's top, by how thick they are, and at its bottom, by how far apart. */
function barHandles(box: ShapeBox, gapName: string): [AdjustHandle, AdjustHandle] {
	const { w, h, share } = box;
	const { inner, outer } = equalBars(box, gapName);
	const mostGap = 1 - 2 * share("adj1", 0.2352, 0.36745);
	return [
		{ at: [0, h / 2 - outer], down: upTo("adj1", 0.36745) },
		{ at: [w, h / 2 - inner], down: upTo(gapName, mostGap) },
	];
}

const mathNotEqual: ShapeHandles = (box) => {
	const { w, h, angle } = box;
	const [thickness, gap] = barHandles(box, "adj3");
	const { inner, outer } = equalBars(box, "adj3");
	const lean = ((angle("adj2", 110) - 90) * Math.PI) / 180;
	const reach = (h / 2 - (Math.abs(Math.sin(lean)) * (outer - inner)) / 2) / Math.cos(lean);
	const slash: AdjustHandle = {
		at: [w / 2 + Math.sin(lean) * reach, h / 2 - Math.cos(lean) * reach],
		// A slash that stands upright is at 90 degrees.
		turn: { ...upTo("adj2", 110, 70), zero: 180 },
	};
	return [thickness, slash, gap];
};

/** The handles of the gallery's equation shapes, stars, banners and callouts that have adjustments, by their a:prstGeom names. */
export const OTHER_HANDLES: Readonly<Record<string, ShapeHandles>> = {
	...STAR_HANDLES,
	ribbon2: risingRibbon,
	ribbon: upendedHandles(risingRibbon),
	ellipseRibbon2: risingCurvedRibbon,
	ellipseRibbon: upendedHandles(risingCurvedRibbon),
	verticalScroll: transposedHandles(horizontalScroll),
	horizontalScroll,
	wave: wave(0.125, 0.2),
	doubleWave: wave(0.0625, 0.125),
	mathPlus: ({ h, s, share }) => [
		{ at: [0, h / 2 - (s * share("adj1", 0.2352, 0.7349)) / 2], down: upTo("adj1", 0.7349) },
	],
	mathMinus: ({ h, share }) => [
		{ at: [0, (h * (1 - share("adj1", 0.2352))) / 2], down: upTo("adj1", 1) },
	],
	mathMultiply,
	mathDivide,
	mathEqual: (box) => barHandles(box, "adj2"),
	mathNotEqual,
	wedgeRectCallout: bubbleTip,
	wedgeRoundRectCallout: bubbleTip,
	wedgeEllipseCallout: bubbleTip,
	cloudCallout: bubbleTip,
	borderCallout1: straightLine,
	borderCallout2: bentLine,
	borderCallout3: doubleBentLine,
	accentCallout1: straightLine,
	accentCallout2: bentLine,
	accentCallout3: doubleBentLine,
	callout1: straightLine,
	callout2: bentLine,
	callout3: doubleBentLine,
	accentBorderCallout1: straightLine,
	accentBorderCallout2: bentLine,
	accentBorderCallout3: doubleBentLine,
};
