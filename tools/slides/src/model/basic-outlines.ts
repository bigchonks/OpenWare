import { cloud } from "./cloud-outline.ts";
import { corneredPen, likeCorners, round, USUAL_CORNER } from "./corner-outlines.ts";
import { type PathPoint, Pen } from "./outline-path.ts";
import {
	ellipseAngle,
	ellipsePoint,
	filled,
	gridShape,
	mirrored,
	polygonShape,
	SHADES,
	type ShapeBox,
	type ShapeDrawing,
	stroked,
	turnBetween,
	whole,
} from "./shape-outline.ts";
import { regularPolygon } from "./star-outlines.ts";

const LIGHTNING: readonly PathPoint[] = [
	[8472, 0],
	[12_860, 6080],
	[11_050, 6797],
	[16_577, 12_007],
	[14_767, 12_877],
	[21_600, 21_600],
	[10_012, 14_915],
	[12_222, 13_987],
	[5022, 9705],
	[7602, 8382],
	[0, 3890],
];

/** What stretches a ring of twelve points from 15 degrees on to the frame. */
const TWELVE_STRETCH = 1 / Math.cos(Math.PI / 12);

function centreOf({ w, h }: ShapeBox): PathPoint {
	return [w / 2, h / 2];
}

function framePen({ w, h }: ShapeBox): Pen {
	return new Pen().polygon([
		[0, 0],
		[w, 0],
		[w, h],
		[0, h],
	]);
}

export const ellipse: ShapeDrawing = (box) => [
	whole(new Pen().ellipse(centreOf(box), box.w / 2, box.h / 2)),
];

export const triangle: ShapeDrawing = polygonShape(({ w, h, share }) => [
	[0, h],
	[w * share("adj", 0.5), 0],
	[w, h],
]);

export const diamond = gridShape(
	[
		[0, 1],
		[1, 0],
		[2, 1],
		[1, 2],
	],
	2,
);

/** The part of the frame's ellipse between the angles of two adjustments: where it starts, and how far it goes. */
function ellipsePart({ w, h, angle }: ShapeBox, usualStart: number, usualEnd: number) {
	const start = ellipseAngle(angle("adj1", usualStart), w / 2, h / 2);
	const sweep = turnBetween(start, ellipseAngle(angle("adj2", usualEnd), w / 2, h / 2));
	return { start, sweep };
}

/** A pen that has drawn that part. */
function partPen(box: ShapeBox, usualStart: number, usualEnd: number): Pen {
	const { start, sweep } = ellipsePart(box, usualStart, usualEnd);
	const radii: PathPoint = [box.w / 2, box.h / 2];
	return new Pen().move(...ellipsePoint(centreOf(box), radii, start)).arc(...radii, start, sweep);
}

const blockArc: ShapeDrawing = (box) => {
	const { start, sweep } = ellipsePart(box, 180, 0);
	const thickness = box.s * box.share("adj3", 0.25, 0.5);
	const inner: PathPoint = [box.w / 2 - thickness, box.h / 2 - thickness];
	const pen = partPen(box, 180, 0);
	pen.line(ellipsePoint(centreOf(box), inner, start + sweep)).arc(...inner, start + sweep, -sweep);
	return [whole(pen.close())];
};

const arc: ShapeDrawing = (box) => [
	filled(partPen(box, 270, 0).line(centreOf(box)).close()),
	stroked(partPen(box, 270, 0)),
];

const teardrop: ShapeDrawing = ({ w, h, share }) => {
	const reach = share("adj", 1, 2);
	const tip: PathPoint = [(w / 2) * (1 + reach), (h / 2) * (1 - reach)];
	const pen = new Pen()
		.move(0, h / 2)
		.arc(w / 2, h / 2, 180, 90)
		.bend([(w / 2 + tip[0]) / 2, 0], tip)
		.bend([w, (h / 2 + tip[1]) / 2], [w, h / 2])
		.arc(w / 2, h / 2, 0, 180);
	return [whole(pen.close())];
};

const frame: ShapeDrawing = (box) => {
	const { w, h, s, share } = box;
	const edge = s * share("adj1", 0.125, 0.5);
	const pen = framePen(box).polygon([
		[edge, edge],
		[w - edge, edge],
		[w - edge, h - edge],
		[edge, h - edge],
	]);
	return [whole(pen)];
};

const halfFrame = polygonShape(({ w, h, s, share }) => {
	const left = s * share("adj2", 0.33333, w / s);
	const top = s * share("adj1", 0.33333, (h - (h * left) / w) / s);
	return [
		[0, 0],
		[w, 0],
		[w - (top * w) / h, top],
		[left, top],
		[left, h - (left * h) / w],
		[0, h],
	];
});

const corner = polygonShape(({ w, h, s, share }) => {
	const left = s * share("adj2", 0.5, w / s);
	const top = h - s * share("adj1", 0.5, h / s);
	return [
		[0, 0],
		[left, 0],
		[left, top],
		[w, top],
		[w, h],
		[0, h],
	];
});

const plus = polygonShape(({ w, h, s, share }) => {
	const arm = s * share("adj", 0.25, 0.5);
	return [
		[0, arm],
		[arm, arm],
		[arm, 0],
		[w - arm, 0],
		[w - arm, arm],
		[w, arm],
		[w, h - arm],
		[w - arm, h - arm],
		[w - arm, h],
		[arm, h],
		[arm, h - arm],
		[0, h - arm],
	];
});

const can: ShapeDrawing = ({ w, h, s, share }) => {
	const lid = (s * share("adj", 0.25, h / 2 / s)) / 2;
	const body = new Pen()
		.move(0, lid)
		.arc(w / 2, lid, 180, -180)
		.line([w, h - lid])
		.arc(w / 2, lid, 0, 180)
		.close();
	return [whole(body), filled(topOf(w, lid), SHADES.light), stroked(topOf(w, lid))];
};

function topOf(width: number, lid: number): Pen {
	return new Pen().ellipse([width / 2, lid], width / 2, lid);
}

/** Sides that are each shaded their own way, with their edges drawn over them. */
function shaded(sides: readonly (readonly [readonly PathPoint[], number])[]) {
	return sides.flatMap(([points, brightness]) => [
		filled(new Pen().polygon(points), brightness),
		stroked(new Pen().polygon(points)),
	]);
}

const cube: ShapeDrawing = ({ w, h, s, share }) => {
	const depth = s * share("adj", 0.25);
	const [right, low]: PathPoint = [w - depth, h - depth];
	const top: PathPoint[] = [
		[0, depth],
		[depth, 0],
		[w, 0],
		[right, depth],
	];
	const side: PathPoint[] = [
		[right, depth],
		[w, 0],
		[w, low],
		[right, h],
	];
	const front: PathPoint[] = [
		[0, depth],
		[right, depth],
		[right, h],
		[0, h],
	];
	return shaded([
		[front, 1],
		[top, SHADES.light],
		[side, SHADES.dark],
	]);
};

const bevel: ShapeDrawing = ({ w, h, s, share }) => {
	const edge = s * share("adj", 0.125, 0.5);
	const outer: PathPoint[] = [
		[0, 0],
		[w, 0],
		[w, h],
		[0, h],
	];
	const inner: PathPoint[] = [
		[edge, edge],
		[w - edge, edge],
		[w - edge, h - edge],
		[edge, h - edge],
	];
	const brightness = [SHADES.light, SHADES.darker, SHADES.dark, SHADES.lighter];
	const sides = outer.map((from, index) => {
		const next = (index + 1) % 4;
		const points = [from, outer[next], inner[next], inner[index]].filter(
			(point) => point !== undefined,
		);
		return [points, brightness[index] ?? 1] as const;
	});
	return shaded([[inner, 1], ...sides]);
};

const donut: ShapeDrawing = (box) => {
	const hole = box.s * box.share("adj", 0.25, 0.5);
	const [x, y] = centreOf(box);
	return [whole(new Pen().ellipse([x, y], x, y).ellipse([x, y], x - hole, y - hole))];
};

const noSmoking: ShapeDrawing = (box) => {
	const band = box.s * box.share("adj", 0.1875, 0.5);
	const [x, y] = centreOf(box);
	const radii: PathPoint = [x - band, y - band];
	const slope = (Math.atan2(box.h, box.w) * 180) / Math.PI;
	const reach = Math.hypot(...ellipsePoint([0, 0], radii, ellipseAngle(slope, ...radii)));
	const half = (Math.atan2(band / 2, reach) * 180) / Math.PI;
	const pen = new Pen().ellipse([x, y], x, y);
	for (const end of [slope, slope + 180]) {
		const start = ellipseAngle(end + half, ...radii);
		const sweep = turnBetween(start, ellipseAngle(end + 180 - half, ...radii));
		pen
			.move(...ellipsePoint([x, y], radii, start))
			.arc(...radii, start, sweep)
			.close();
	}
	return [whole(pen)];
};

const foldedCorner: ShapeDrawing = ({ w, h, s, share }) => {
	const fold = s * share("adj", USUAL_CORNER, 0.5);
	const page = new Pen().polygon([
		[0, 0],
		[w, 0],
		[w, h - fold],
		[w - fold, h],
		[0, h],
	]);
	const flap: PathPoint[] = [
		[w - fold, h],
		[w - fold * 0.8, h - fold * 0.8],
		[w, h - fold],
	];
	return [whole(page), ...shaded([[flap, SHADES.dark]])];
};

const smileyFace: ShapeDrawing = (box) => {
	const smile = Math.min(0.04653, Math.max(-0.04653, box.offset("adj", 0.04653))) * 21_600;
	const pen = () => new Pen(box.w / 21_600, box.h / 21_600);
	const eyes = () => pen().ellipse([7340, 7570], 1125, 1125).ellipse([14_260, 7570], 1125, 1125);
	const mouth = pen()
		.move(4969, 16_515 - smile)
		.bend([10_800, 16_515 + 3 * smile], [16_640, 16_515 - smile]);
	return [...ellipse(box), filled(eyes(), SHADES.dark), stroked(eyes()), stroked(mouth)];
};

const heart: ShapeDrawing = ({ w, h }) => {
	const pen = new Pen(w / 48, h / 12)
		.move(24, 3)
		.curve([34, -4], [73, 3], [24, 12])
		.curve([-25, 3], [14, -4], [24, 3]);
	return [whole(pen.close())];
};

/** A point of the unit square turned a quarter clockwise about its centre, `quarters` times. */
function turned([x, y]: PathPoint, quarters: number): PathPoint {
	return quarters === 0 ? [x, y] : turned([1 - y, x], quarters - 1);
}

const sun: ShapeDrawing = (box) => {
	const radius = 0.5 - Math.max(0.125, box.share("adj", 0.25, 0.46875));
	const far = 1 - 0.75 * (0.5 - radius * 0.9239);
	const wide = 0.75 * (0.5 - radius * 0.3827);
	const rays: PathPoint[][] = [
		[
			[1, 0.5],
			[far, wide + 0.125],
			[far, 0.875 - wide],
		],
		[
			[0.8536, 0.1464],
			[far - 0.0366, wide + 0.0366],
			[0.9634 - wide, 1.0366 - far],
		],
	];
	const pen = new Pen(box.w, box.h);
	for (const ray of rays) {
		for (const quarters of [0, 1, 2, 3]) pen.polygon(ray.map((point) => turned(point, quarters)));
	}
	return [whole(pen.ellipse([0.5, 0.5], radius, radius))];
};

const moon: ShapeDrawing = ({ w, h, share }) => {
	const waist = share("adj", 0.5, 0.875);
	// The circle through the moon's two tips and its waist, in units of its width and half its height.
	const centre = (2 - waist ** 2) / (2 * (1 - waist));
	const radius = centre - waist;
	const tip = (Math.atan2(1, centre - 1) * 180) / Math.PI;
	const pen = new Pen(w, h / 2)
		.move(1, 2)
		.arc(1, 1, 90, 180)
		.arc(radius, radius, 180 + tip, -2 * tip);
	return [whole(pen.close())];
};

/** The left one of two brackets, `reach` wide and with corners `bend` high. */
function bracketPen({ h }: ShapeBox, reach: number, bend: number): Pen {
	return new Pen()
		.move(reach, h)
		.arc(reach, bend, 90, 90)
		.line([0, bend])
		.arc(reach, bend, 180, 90);
}

const leftBracket: ShapeDrawing = (box) => {
	const pen = () => bracketPen(box, box.w, box.s * box.share("adj", 0.08333, box.h / 2 / box.s));
	return [filled(pen().close()), stroked(pen())];
};

/** The left one of two braces, `reach` wide, with its point `middle` down and corners `bend` high. */
function bracePen({ h }: ShapeBox, reach: number, bend: number, middle: number): Pen {
	const half = reach / 2;
	return new Pen()
		.move(reach, h)
		.arc(half, bend, 90, 90)
		.line([half, middle + bend])
		.arc(half, bend, 0, -90)
		.arc(half, bend, 90, -90)
		.line([half, bend])
		.arc(half, bend, 180, 90);
}

const leftBrace: ShapeDrawing = (box) => {
	const { w, h, s, share } = box;
	const middle = share("adj2", 0.5);
	const bend = s * share("adj1", 0.08333, (Math.min(middle, 1 - middle) * h) / 2 / s);
	const pen = () => bracePen(box, w, bend, h * middle);
	return [filled(pen().close()), stroked(pen())];
};

/** The left one of a pair of marks and the right one, which mirrors it. */
function pair(left: (box: ShapeBox) => Pen): ShapeDrawing {
	const drawLeft: ShapeDrawing = (box) => [stroked(left(box))];
	return (box) => [...drawLeft(box), ...mirrored(drawLeft)(box)];
}

const bracketPair: ShapeDrawing = (box) => {
	const size = box.s * box.share("adj", USUAL_CORNER, 0.5);
	const inside = corneredPen(box, Array(4).fill(round(size)));
	return [filled(inside), ...pair(() => bracketPen(box, size, size))(box)];
};

const bracePair: ShapeDrawing = (box) => {
	const size = box.s * box.share("adj", 0.08333, 0.25);
	return pair(() => bracePen(box, 2 * size, size, box.h / 2))(box);
};

/** The basic shapes of the gallery, by their a:prstGeom names. */
export const BASIC_SHAPES = {
	ellipse,
	triangle,
	rtTriangle: gridShape(
		[
			[0, 1],
			[0, 0],
			[1, 1],
		],
		1,
	),
	parallelogram: polygonShape(({ w, h, s, share }) => {
		const lean = s * share("adj", 0.25, w / s);
		return [
			[0, h],
			[lean, 0],
			[w, 0],
			[w - lean, h],
		];
	}),
	trapezoid: polygonShape(({ w, h, s, share }) => {
		const lean = s * share("adj", 0.25, w / 2 / s);
		return [
			[0, h],
			[lean, 0],
			[w - lean, 0],
			[w, h],
		];
	}),
	diamond,
	pentagon: regularPolygon({ count: 5, stretchX: 1.05146, stretchY: 1.10557, hangs: true }),
	hexagon: polygonShape(({ w, h, s, share }) => {
		const side = s * share("adj", 0.25, w / 2 / s);
		return [
			[0, h / 2],
			[side, 0],
			[w - side, 0],
			[w, h / 2],
			[w - side, h],
			[side, h],
		];
	}),
	heptagon: regularPolygon({ count: 7, stretchX: 1.02572, stretchY: 1.0521, hangs: true }),
	octagon: likeCorners("snip", 0.29289),
	decagon: regularPolygon({ count: 10, start: 0, stretchY: 1.05146 }),
	dodecagon: regularPolygon({
		count: 12,
		start: 15,
		stretchX: TWELVE_STRETCH,
		stretchY: TWELVE_STRETCH,
	}),
	pie: (box) => [whole(partPen(box, 0, 270).line(centreOf(box)).close())],
	chord: (box) => [whole(partPen(box, 45, 270).close())],
	teardrop,
	frame,
	halfFrame,
	corner,
	diagStripe: polygonShape(({ w, h, share }) => {
		const edge = share("adj", 0.5);
		return [
			[0, h * edge],
			[w * edge, 0],
			[w, 0],
			[0, h],
		];
	}),
	plus,
	plaque: likeCorners("scoop"),
	can,
	cube,
	bevel,
	donut,
	noSmoking,
	blockArc,
	foldedCorner,
	smileyFace,
	heart,
	lightningBolt: gridShape(LIGHTNING, 21_600),
	sun,
	moon,
	cloud,
	arc,
	bracketPair,
	bracePair,
	leftBracket,
	rightBracket: mirrored(leftBracket),
	leftBrace,
	rightBrace: mirrored(leftBrace),
} satisfies Record<string, ShapeDrawing>;
