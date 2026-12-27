import { type PathPoint, Pen } from "./outline-path.ts";
import {
	ellipsePoint,
	filled,
	gridShape,
	polygonShape,
	SHADES,
	type ShapeBox,
	type ShapeDrawing,
	stroked,
	transposed,
	upended,
	whole,
} from "./shape-outline.ts";

/** How points lie around a shape's centre. */
interface Ring {
	readonly count: number;
	/** Where the first point is, in degrees clockwise from the right; at the top unless given. */
	readonly start?: number;
	/** What stretches the ring so that its outermost points reach the frame. */
	readonly stretchX?: number;
	readonly stretchY?: number;
	/** Whether the ring hangs from the frame's top, as one with a point there and none below does. */
	readonly hangs?: boolean;
}

/** The points of a ring at a share of its radius, turned by a share of the gap between two. */
function ringPoints({ w, h }: ShapeBox, ring: Ring, radius = 1, turn = 0): PathPoint[] {
	const { count, start = -90, stretchX = 1, stretchY = 1, hangs = false } = ring;
	const radii: PathPoint = [(w / 2) * stretchX * radius, (h / 2) * stretchY * radius];
	const centre: PathPoint = [w / 2, (h / 2) * (hangs ? stretchY : 1)];
	return Array.from({ length: count }, (_, index) =>
		ellipsePoint(centre, radii, start + ((index + turn) * 360) / count),
	);
}

export function regularPolygon(ring: Ring): ShapeDrawing {
	return polygonShape((box) => ringPoints(box, ring));
}

/** A star's outer points, and at what share of their distance its inner ones usually lie. */
interface Star extends Ring {
	readonly usual: number;
}

/** The inner points of a star, which lie at an adjustable share of the outer ones' distance. */
export function innerPoints(box: ShapeBox, star: Star): PathPoint[] {
	return ringPoints(box, star, box.share("adj", star.usual, 0.5) * 2, 0.5);
}

function star(ring: Star): ShapeDrawing {
	return polygonShape((box) => {
		const inner = innerPoints(box, ring);
		return ringPoints(box, ring).flatMap((point, index) => [point, inner[index] ?? point]);
	});
}

const EIGHT_POINTS: readonly PathPoint[] = [
	[10_800, 5800],
	[14_522, 0],
	[14_155, 5325],
	[18_380, 4457],
	[16_702, 7315],
	[21_097, 8137],
	[17_607, 10_475],
	[21_600, 13_290],
	[16_837, 12_942],
	[18_145, 18_095],
	[14_020, 14_457],
	[13_247, 19_737],
	[10_532, 14_935],
	[8485, 21_600],
	[7715, 15_627],
	[4762, 17_617],
	[5667, 13_937],
	[135, 14_587],
	[3722, 11_775],
	[0, 8615],
	[4627, 7617],
	[370, 2295],
	[7312, 6320],
	[8352, 2295],
];

const FOURTEEN_POINTS: readonly PathPoint[] = [
	[11_462, 4342],
	[14_790, 0],
	[14_525, 5777],
	[18_007, 3172],
	[16_380, 6532],
	[21_600, 6645],
	[16_985, 9402],
	[18_270, 11_290],
	[16_380, 12_310],
	[18_877, 15_632],
	[14_640, 14_350],
	[14_942, 17_370],
	[12_180, 15_935],
	[11_612, 18_842],
	[9872, 17_370],
	[8700, 19_712],
	[7527, 18_125],
	[4917, 21_600],
	[4805, 18_240],
	[1285, 17_825],
	[3330, 15_370],
	[0, 12_877],
	[3935, 11_592],
	[1172, 8270],
	[5372, 7817],
	[4502, 3625],
	[8550, 6382],
	[9722, 1887],
];

/** Draws the edges of a ribbon, which follow a parabola that is `rise` points higher in the middle than at the ends. */
class RibbonPen extends Pen {
	private readonly width: number;
	private readonly rise: number;

	constructor(width: number, rise: number) {
		super();
		this.width = width;
		this.rise = rise;
	}

	private lift(x: number): number {
		return this.rise * (1 - (4 * x * (this.width - x)) / this.width ** 2);
	}

	/** The place at `y` of the flat ribbon. */
	place(x: number, y: number): PathPoint {
		return [x, y + this.lift(x)];
	}

	/** Goes along the ribbon at `y` of the flat one, from one place across to another. */
	along(y: number, from: number, to: number): this {
		const slope = (-4 * this.rise * (this.width - 2 * from)) / this.width ** 2;
		const [x, start] = this.place(from, y);
		const middle = (from + to) / 2;
		return this.line([x, start]).bend([middle, start + slope * (middle - from)], this.place(to, y));
	}
}

/** A ribbon with its middle raised over its two ends. */
function ribbon(usualDrop: number, usualRise: number): ShapeDrawing {
	return ({ w, h, share }) => {
		const rise = usualRise === 0 ? 0 : h * share("adj3", usualRise, 0.5);
		const height = h - rise;
		const drop = height * share("adj1", usualDrop, 0.33333);
		const half = (w * share("adj2", 0.5, 0.75)) / 2;
		const [left, right, fold] = [w / 2 - half, w / 2 + half, Math.min(w / 8, half / 2)];
		const pen = () => new RibbonPen(w, rise);
		/** The end of the ribbon from its notched edge at `edge` to its fold at `inner`, under the middle. */
		const end = (edge: number, side: number, inner: number) => {
			const drawn = pen();
			const notch = drawn.place(edge === 0 ? w / 8 : (w * 7) / 8, (drop + height) / 2);
			return drawn
				.move(...drawn.place(edge, drop))
				.along(drop, edge, side)
				.line(drawn.place(side, height - drop), drawn.place(inner, height - drop))
				.along(height, inner, edge)
				.line(notch)
				.close();
		};
		const folded = (side: number, inner: number) => {
			const drawn = pen();
			return drawn.polygon([
				drawn.place(side, height - drop),
				drawn.place(inner, height - drop),
				drawn.place(inner, height),
			]);
		};
		const middle = pen();
		middle
			.move(...middle.place(left, 0))
			.along(0, left, right)
			.along(height - drop, right, left)
			.close();
		const folds = [folded(left, left + fold), folded(right, right - fold)];
		return [
			whole(end(0, left, left + fold)),
			whole(end(w, right, right - fold)),
			...folds.flatMap((each) => [filled(each, SHADES.dark), stroked(each)]),
			whole(middle),
		];
	};
}

/** A sheet rolled up at its left end below and at its right end above. */
const scroll: ShapeDrawing = ({ w, h, s, share }) => {
	const roll = s * share("adj", 0.125, 0.25);
	const [half, curl] = [roll / 2, roll / 4];
	const sheet = new Pen()
		.move(0, roll + half)
		.arc(half, half, 180, 90)
		.line([w - roll, roll], [w - roll, half])
		.arc(half, half, 180, 180)
		.line([w, h - roll - half])
		.arc(half, half, 0, 90)
		.line([roll, h - roll], [roll, h - half])
		.arc(half, half, 0, 180)
		.close();
	const rolls = new Pen()
		.move(w - roll, roll)
		.line([w - half, roll])
		.arc(half, half, 90, -90)
		.move(w - half, roll)
		.line([w - half, half])
		.arc(curl, curl, 0, 180)
		.move(roll, h - roll)
		.line([roll, roll + half])
		.arc(half, half, 0, 180)
		.move(half, 2 * roll)
		.line([half, roll + half])
		.arc(curl, curl, 180, 180);
	return [whole(sheet), stroked(rolls)];
};

/** A flag whose top and bottom edges wave `count` times. */
function wave(count: number, usual: number, most: number): ShapeDrawing {
	return ({ w, h, share, offset }) => {
		const height = h * share("adj1", usual, most);
		const lean = w * Math.min(0.1, Math.max(-0.1, offset("adj2", 0)));
		const [topLeft, bottomLeft] = [Math.max(0, -lean), Math.max(0, lean)];
		const length = (w - Math.abs(lean)) / count;
		const swing = (height * 10) / 3;
		const pen = new Pen().move(topLeft, height);
		for (let at = 0; at < count; at++) {
			const x = topLeft + at * length;
			pen.curve(
				[x + length / 3, height - swing],
				[x + (length * 2) / 3, height + swing],
				[x + length, height],
			);
		}
		const low = h - height;
		pen.line([bottomLeft + count * length, low]);
		for (let at = count; at > 0; at--) {
			const x = bottomLeft + at * length;
			pen.curve(
				[x - length / 3, low + swing],
				[x - (length * 2) / 3, low - swing],
				[x - length, low],
			);
		}
		return [whole(pen.close())];
	};
}

const risingRibbon = ribbon(0.16667, 0);
const risingCurvedRibbon = ribbon(0.25, 0.125);

/** How the points of the stars lie. */
export const STAR_RINGS = {
	star4: { count: 4, usual: 0.125 },
	star5: { count: 5, stretchX: 1.05146, stretchY: 1.10557, hangs: true, usual: 0.19098 },
	star6: { count: 6, stretchX: 1.1547, usual: 0.28868 },
	star7: { count: 7, stretchX: 1.02572, stretchY: 1.0521, hangs: true, usual: 0.34601 },
	star8: { count: 8, usual: 0.375 },
	star10: { count: 10, stretchX: 1.05146, usual: 0.42533 },
	star12: { count: 12, usual: 0.375 },
	star16: { count: 16, usual: 0.375 },
	star24: { count: 24, usual: 0.375 },
	star32: { count: 32, usual: 0.375 },
} satisfies Record<string, Star>;

/** The stars and banners of the gallery, by their a:prstGeom names. */
export const STARS = {
	irregularSeal1: gridShape(EIGHT_POINTS, 21_600),
	irregularSeal2: gridShape(FOURTEEN_POINTS, 21_600),
	star4: star(STAR_RINGS.star4),
	star5: star(STAR_RINGS.star5),
	star6: star(STAR_RINGS.star6),
	star7: star(STAR_RINGS.star7),
	star8: star(STAR_RINGS.star8),
	star10: star(STAR_RINGS.star10),
	star12: star(STAR_RINGS.star12),
	star16: star(STAR_RINGS.star16),
	star24: star(STAR_RINGS.star24),
	star32: star(STAR_RINGS.star32),
	ribbon2: risingRibbon,
	ribbon: upended(risingRibbon),
	ellipseRibbon2: risingCurvedRibbon,
	ellipseRibbon: upended(risingCurvedRibbon),
	verticalScroll: transposed(scroll),
	horizontalScroll: scroll,
	wave: wave(1, 0.125, 0.2),
	doubleWave: wave(2, 0.0625, 0.125),
} satisfies Record<string, ShapeDrawing>;
