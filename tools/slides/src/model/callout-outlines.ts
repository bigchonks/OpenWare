import { cloud } from "./cloud-outline.ts";
import { corneredPen, round, USUAL_CORNER } from "./corner-outlines.ts";
import { type PathPoint, Pen } from "./outline-path.ts";
import {
	ellipsePoint,
	filled,
	type ShapeBox,
	type ShapeDrawing,
	stroked,
	whole,
} from "./shape-outline.ts";

/** Where on a side a bubble's tail starts and ends, in its first half and in its second, as shares of its length. */
const TAIL_ENDS = {
	first: [2 / 12, 5 / 12],
	second: [7 / 12, 10 / 12],
} as const;

/** How far to each side of its direction the tail of an oval bubble starts, in degrees. */
const TAIL_HALF = 11;

/** The bubbles that lead from a cloud to what it is thought by: how far along the way each is, and its radius as a share of the shorter side. */
const THOUGHTS = [
	{ along: 0.2, radius: 1 / 12 },
	{ along: 0.6, radius: 1 / 18 },
	{ along: 1, radius: 1 / 36 },
];

/** Where a bubble's tail points, from the middle of the frame. */
function tailOf({ w, h, offset }: ShapeBox): PathPoint {
	return [w * offset("adj1", -0.20833), h * offset("adj2", 0.625)];
}

/** The tail's points on the side that it stands out of, clockwise, for each side from the top on. */
function bubbleTails(box: ShapeBox): PathPoint[][] {
	const { w, h } = box;
	const [across, down] = tailOf(box);
	const tip: PathPoint = [w / 2 + across, h / 2 + down];
	const ends = (toward: number) => (toward > 0 ? TAIL_ENDS.second : TAIL_ENDS.first);
	if (Math.abs(down) * w > Math.abs(across) * h) {
		const [from, to] = ends(across);
		if (down < 0) return [[[w * from, 0], tip, [w * to, 0]]];
		return [[], [], [[w * to, h], tip, [w * from, h]]];
	}
	const [from, to] = ends(down);
	if (across > 0) return [[], [[w, h * from], tip, [w, h * to]]];
	return [[], [], [], [[0, h * to], tip, [0, h * from]]];
}

const wedgeEllipseCallout: ShapeDrawing = (box) => {
	const { w, h } = box;
	const [across, down] = tailOf(box);
	const direction = (Math.atan2(down / h, across / w) * 180) / Math.PI;
	const centre: PathPoint = [w / 2, h / 2];
	const pen = new Pen()
		.move(w / 2 + across, h / 2 + down)
		.line(ellipsePoint(centre, centre, direction + TAIL_HALF))
		.arc(w / 2, h / 2, direction + TAIL_HALF, 360 - 2 * TAIL_HALF);
	return [whole(pen.close())];
};

const cloudCallout: ShapeDrawing = (box) => {
	const { w, h, s } = box;
	const [across, down] = tailOf(box);
	const direction = (Math.atan2(down / h, across / w) * 180) / Math.PI;
	const [x, y] = ellipsePoint([0, 0], [w / 2, h / 2], direction);
	const bubbles = THOUGHTS.map(({ along, radius }) => {
		const centre: PathPoint = [w / 2 + x + (across - x) * along, h / 2 + y + (down - y) * along];
		return whole(new Pen().ellipse(centre, s * radius, s * radius));
	});
	return [...cloud(box), ...bubbles];
};

/** The points of a line callout's line by default, from its box out: each down, then across, as the adjustments go. */
const LINES = {
	straight: [
		[0.1875, -0.08333],
		[1.125, -0.38333],
	],
	bent: [
		[0.1875, -0.08333],
		[0.1875, -0.16667],
		[1.125, -0.46667],
	],
	doubleBent: [
		[0.1875, -0.08333],
		[0.1875, -0.16667],
		[1, -0.16667],
		[1.12963, -0.08333],
	],
} as const;

/** A box with a line to what it is about. `hasBar` puts a bar beside the box where the line starts. */
function lineCallout(
	kind: keyof typeof LINES,
	{ hasBorder, hasBar }: { hasBorder: boolean; hasBar: boolean },
): ShapeDrawing {
	return (box) => {
		const { w, h, offset } = box;
		const [first = [0, 0], ...others] = LINES[kind].map(([down, across], index): PathPoint => {
			const name = (part: number) => `adj${index * 2 + part}`;
			return [w * offset(name(2), across), h * offset(name(1), down)];
		});
		const lead = new Pen().move(...first).line(...others);
		if (hasBar) lead.move(first[0], 0).line([first[0], h]);
		const frame = corneredPen(box, []);
		return [hasBorder ? whole(frame) : filled(frame), stroked(lead)];
	};
}

const PLAIN = { hasBorder: true, hasBar: false };
const ACCENT = { hasBorder: false, hasBar: true };
const BARE = { hasBorder: false, hasBar: false };
const FULL = { hasBorder: true, hasBar: true };

/** The callouts of the gallery, by their a:prstGeom names. */
export const CALLOUTS = {
	wedgeRectCallout: (box) => [whole(corneredPen(box, [], bubbleTails(box)))],
	wedgeRoundRectCallout: (box) => {
		const corner = round(box.s * box.share("adj3", USUAL_CORNER, 0.5));
		return [whole(corneredPen(box, Array(4).fill(corner), bubbleTails(box)))];
	},
	wedgeEllipseCallout,
	cloudCallout,
	borderCallout1: lineCallout("straight", PLAIN),
	borderCallout2: lineCallout("bent", PLAIN),
	borderCallout3: lineCallout("doubleBent", PLAIN),
	accentCallout1: lineCallout("straight", ACCENT),
	accentCallout2: lineCallout("bent", ACCENT),
	accentCallout3: lineCallout("doubleBent", ACCENT),
	callout1: lineCallout("straight", BARE),
	callout2: lineCallout("bent", BARE),
	callout3: lineCallout("doubleBent", BARE),
	accentBorderCallout1: lineCallout("straight", FULL),
	accentBorderCallout2: lineCallout("bent", FULL),
	accentBorderCallout3: lineCallout("doubleBent", FULL),
} satisfies Record<string, ShapeDrawing>;
