import {
	type AdjustHandle,
	mirroredHandles,
	type ShapeHandles,
	transposedHandles,
	upendedHandles,
	upTo,
	WHOLE_TURN,
} from "./adjust-handle.ts";
import { headSizes } from "./arrow-outlines.ts";
import type { PathPoint } from "./outline-path.ts";
import { ellipseAngle, ellipsePoint, type ShapeBox } from "./shape-outline.ts";

/** The handle at the top edge of an arrow's shaft, by its thickness, at a place across. */
function shaftEdge({ h, share }: ShapeBox, x: number): AdjustHandle {
	return { at: [x, (h * (1 - share("adj1", 0.5))) / 2], down: upTo("adj1", 1) };
}

/** An arrow pointing right whose head takes at most `most` of its width. */
function rightArrow(most = 1): ShapeHandles {
	return (box) => {
		const { w, s, share } = box;
		const reach = (w * most) / s;
		const neck = w - s * share("adj2", 0.5, reach);
		return [shaftEdge(box, 0), { at: [neck, 0], across: upTo("adj2", reach) }];
	};
}

const leftRightArrow: ShapeHandles = (box) => {
	const { w, s, share } = box;
	const most = w / 2 / s;
	const head = s * share("adj2", 0.5, most);
	return [shaftEdge(box, head), { at: [head, 0], across: upTo("adj2", most) }];
};

/** How long the head of an arrow is, a share of the shorter side, and the most that its third adjustment takes. */
interface HeadLength {
	readonly usual: number;
	readonly most: number;
}

/** The handles of the head that points up, of an arrow with several like ones, about a place across: those of its shaft, its width and its length. */
function upwardHead(box: ShapeBox, x: number, length: HeadLength): AdjustHandle[] {
	const { w, s, share } = box;
	const { head, shaft } = headSizes(box, length.usual, 0.5);
	const long = s * share("adj3", length.usual, length.most);
	return [
		{ at: [x - shaft, long], across: upTo("adj1", (2 * head) / s) },
		{ at: [x - head, 0], across: upTo("adj2", 0.5) },
		{ at: [w, long], down: upTo("adj3", length.most) },
	];
}

/** An arrow with a head at the middle of its top. */
function middleHead(usual: number): (box: ShapeBox) => AdjustHandle[] {
	return (box) => {
		const { head } = headSizes(box, usual, 0.5);
		return upwardHead(box, box.w / 2, { usual, most: 0.5 - head / box.s });
	};
}

const leftUpArrow: ShapeHandles = (box) => {
	const { head } = headSizes(box, 0.25, 0.5);
	return upwardHead(box, box.w - head, { usual: 0.25, most: 1 - (2 * head) / box.s });
};

const bentArrow: ShapeHandles = (box) => {
	const { w, h, s, share } = box;
	const { head, shaft } = headSizes(box, 0.25, 0.5);
	const neck = w - s * share("adj3", 0.25, 0.5);
	const bend = Math.min(neck, h - head + shaft) / s;
	return [
		{ at: [2 * shaft, h], across: upTo("adj1", (2 * head) / s) },
		{ at: [w, 2 * head], down: upTo("adj2", 0.5) },
		{ at: [neck, 0], across: upTo("adj3", 0.5) },
		{ at: [s * share("adj4", 0.4375, bend), 0], across: upTo("adj4", bend) },
	];
};

const uturnArrow: ShapeHandles = (box) => {
	const { w, h, s, share } = box;
	const { head, shaft } = headSizes(box, 0.25, 0.25);
	const length = s * share("adj3", 0.25, h / s);
	const tip = Math.max(length, h * share("adj5", 0.75));
	const bend = Math.min((w - head + shaft) / 2, tip - length) / s;
	return [
		{ at: [2 * shaft, h], across: upTo("adj1", (2 * head) / s) },
		{ at: [w - 2 * head, tip], across: upTo("adj2", 0.25) },
		{ at: [w, tip - length], down: upTo("adj3", tip / s) },
		{ at: [s * share("adj4", 0.4375, bend), 0], across: upTo("adj4", bend) },
		{ at: [w - head, tip], down: upTo("adj5", 1, length / h) },
	];
};

const bentUpArrow: ShapeHandles = ({ w, h, s, share }) => [
	{ at: [0, h - s * share("adj1", 0.25, 0.5)], down: upTo("adj1", 0.5) },
	{ at: [w - 2 * s * share("adj2", 0.25, 0.5), 0], across: upTo("adj2", 0.5) },
	{ at: [w, s * share("adj3", 0.25, 0.5)], down: upTo("adj3", 0.5) },
];

const curvedRightArrow: ShapeHandles = ({ w, h, s, share }) => {
	const most = h / 2 / s;
	const head = s * share("adj2", 0.5, most);
	const thick = Math.min(head, s * share("adj1", 0.25));
	const radius = h / 2 - (thick + head) / 4;
	/** How far across the band reaches before it is as steep as it is thick. */
	const reach = (w * Math.sqrt(Math.max(0, 1 - (thick / 2 / radius) ** 2))) / s;
	const neck = w - s * share("adj3", 0.25, reach);
	return [
		{ at: [neck, h - (head + thick) / 2], down: upTo("adj1", head / s) },
		{ at: [w, h - head], down: upTo("adj2", most) },
		{ at: [neck, h], across: upTo("adj3", reach) },
	];
};

/** An arrow as thick as an arrow's head at one end, by its only adjustment. */
const headDepth: ShapeHandles = ({ w, s, share }) => [
	{ at: [w - s * share("adj", 0.5, w / s), 0], across: upTo("adj", w / s) },
];

const rightArrowCallout: ShapeHandles = (box) => {
	const { w, h, s, share } = box;
	const most = h / 2 / s;
	const { head, shaft } = headSizes(box, 0.25, most);
	const neck = w - s * share("adj3", 0.25, w / s);
	return [
		{ at: [neck, h / 2 - shaft], down: upTo("adj1", (2 * head) / s) },
		{ at: [w, h / 2 - head], down: upTo("adj2", most) },
		{ at: [neck, 0], across: upTo("adj3", w / s) },
		{ at: [w * share("adj4", 0.64977, neck / w), h], across: upTo("adj4", neck / w) },
	];
};

const leftRightArrowCallout: ShapeHandles = (box) => {
	const { w, h, s, share } = box;
	const [mostHead, mostLength] = [h / 2 / s, w / 2 / s];
	const { head, shaft } = headSizes(box, 0.25, mostHead);
	const length = s * share("adj3", 0.25, mostLength);
	const mostBox = 1 - (2 * length) / w;
	return [
		{ at: [length, h / 2 - shaft], down: upTo("adj1", (2 * head) / s) },
		{ at: [0, h / 2 - head], down: upTo("adj2", mostHead) },
		{ at: [length, 0], across: upTo("adj3", mostLength) },
		{ at: [(w * (1 - share("adj4", 0.48123, mostBox))) / 2, h], across: upTo("adj4", mostBox) },
	];
};

const quadArrowCallout: ShapeHandles = (box) => {
	const { h, s, share } = box;
	const { head, shaft } = headSizes(box, 0.18515, 0.5);
	const length = s * share("adj3", 0.18515, 0.5 - head / s);
	const [least, most] = [(2 * shaft) / h, 1 - (2 * length) / h];
	const side = Math.max(least, share("adj4", 0.48123, most));
	return [
		...middleHead(0.18515)(box),
		{ at: [0, (h * (1 - side)) / 2], down: upTo("adj4", most, least) },
	];
};

const circularArrow: ShapeHandles = ({ w, h, s, share, angle }) => {
	const headShare = share("adj5", 0.125, 0.25);
	const head = s * headShare;
	const shaft = (s * share("adj1", 0.125, 0.25)) / 2;
	const end = angle("adj3", 340.96);
	/** The place in a direction on the ellipse `outwards` of the band's middle. */
	const at = (degrees: number, outwards: number): PathPoint => {
		const radii: PathPoint = [w / 2 - head + outwards, h / 2 - head + outwards];
		return ellipsePoint([w / 2, h / 2], radii, ellipseAngle(degrees, ...radii));
	};
	const [x, y] = at(end, 0);
	const inner = s / 2 - head - shaft;
	const reach = Math.min(1, inner / Math.hypot(x - w / 2, y - h / 2));
	/** The tip goes no further than where the head would cut into the ellipse inside the band. */
	const mostTip = (Math.acos(reach) * 180) / Math.PI;
	return [
		{
			at: at(end, shaft),
			turn: upTo("adj3", WHOLE_TURN),
			away: upTo("adj1", Math.min(0.25, 2 * headShare)),
		},
		{ at: at(end + angle("adj2", 19.04), 0), turn: { ...upTo("adj2", mostTip), zero: end } },
		{ at: at(angle("adj4", 180), shaft), turn: upTo("adj4", WHOLE_TURN) },
		{ at: at(end, -head), away: upTo("adj5", 0.25) },
	];
};

const leftArrow = mirroredHandles(rightArrow());
const leftArrowCallout = mirroredHandles(rightArrowCallout);
const curvedDownArrow = transposedHandles(curvedRightArrow);

/** The handles of the gallery's block arrows, by their a:prstGeom names. */
export const ARROW_HANDLES = {
	rightArrow: rightArrow(),
	leftArrow,
	upArrow: transposedHandles(leftArrow),
	downArrow: transposedHandles(rightArrow()),
	leftRightArrow,
	upDownArrow: transposedHandles(leftRightArrow),
	quadArrow: middleHead(0.225),
	leftRightUpArrow: middleHead(0.25),
	bentArrow,
	uturnArrow,
	leftUpArrow,
	bentUpArrow,
	curvedRightArrow,
	curvedLeftArrow: mirroredHandles(curvedRightArrow),
	curvedUpArrow: upendedHandles(curvedDownArrow),
	curvedDownArrow,
	stripedRightArrow: rightArrow(27 / 32),
	notchedRightArrow: rightArrow(),
	homePlate: headDepth,
	chevron: headDepth,
	rightArrowCallout,
	downArrowCallout: transposedHandles(rightArrowCallout),
	leftArrowCallout,
	upArrowCallout: transposedHandles(leftArrowCallout),
	leftRightArrowCallout,
	quadArrowCallout,
	circularArrow,
} satisfies Record<string, ShapeHandles>;
