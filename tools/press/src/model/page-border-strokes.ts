import { type BorderStroke, borderStrokes } from "./border-strokes.ts";
import type { Art } from "./page-art.ts";
import { PAGE_SIDES, type PageBorder, type PageSide } from "./page-borders.ts";
import type { PlacedPageBorder } from "./placed-page-border.ts";

type Point = readonly [number, number];

/** A step of an outline: the point that a line goes to, or the two that bend a curve and the one it goes to. */
type Step = readonly [Point] | readonly [Point, Point, Point];

/** A shape 1 wide and high round 0, 0. Its first number goes along the side of the page, its second out from it. */
type Outline = readonly Step[];

/** The side of a page that an art runs along. */
interface Run {
	readonly from: number;
	readonly to: number;
	/** Whether the sides at its start and at its end are drawn, which it meets in the corners. */
	readonly meets: readonly [boolean, boolean];
	/** Whether it is one of the two that the shapes in the corners belong to. */
	readonly hasCorners: boolean;
	/** The point of the page that is so far along the side and so far out from its middle. */
	readonly place: (along: number, out: number) => Point;
}

/** The space between two shapes, in their widths. */
const GAP = 0.5;

/** How thick an unbroken line is drawn, in widths of its border. */
const THICKNESS = 0.2;

/** How far the points that bend a quarter of a circle are from its ends, in its radii. */
const ROUND = 0.5523;

function lines(...points: readonly Point[]): Outline {
	return points.map((point) => [point] as const);
}

function dot(): Outline {
	const [r, bend] = [0.5, 0.5 * ROUND];
	return [
		[[r, 0]],
		[
			[r, bend],
			[bend, r],
			[0, r],
		],
		[
			[-bend, r],
			[-r, bend],
			[-r, 0],
		],
		[
			[-r, -bend],
			[-bend, -r],
			[0, -r],
		],
		[
			[bend, -r],
			[r, -bend],
			[r, 0],
		],
	];
}

/** A star with five points, one of which points out. */
function star(): Outline {
	const corners = Array.from({ length: 10 }, (_, index): Point => {
		const radius = index % 2 === 0 ? 0.5 : 0.2;
		const angle = (index * Math.PI) / 5;
		return [radius * Math.sin(angle), radius * Math.cos(angle)];
	});
	return lines(...corners);
}

const HEART: Outline = [
	[[0, -0.45]],
	[
		[-0.65, 0],
		[-0.5, 0.45],
		[-0.25, 0.45],
	],
	[
		[-0.1, 0.45],
		[0, 0.35],
		[0, 0.2],
	],
	[
		[0, 0.35],
		[0.1, 0.45],
		[0.25, 0.45],
	],
	[
		[0.5, 0.45],
		[0.65, 0],
		[0, -0.45],
	],
];

/** The shape that each art repeats. */
const OUTLINES: Readonly<Partial<Record<Art, Outline>>> = {
	Dots: dot(),
	Squares: lines([-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]),
	Dashes: lines([-0.5, -0.2], [0.5, -0.2], [0.5, 0.2], [-0.5, 0.2]),
	Diamonds: lines([0, -0.5], [0.5, 0], [0, 0.5], [-0.5, 0]),
	Triangles: lines([-0.5, -0.5], [0.5, -0.5], [0, 0.5]),
	Stars: star(),
	Hearts: HEART,
};

function written(points: readonly Point[]): string {
	return points.flatMap((point) => point.map((each) => Number(each.toFixed(2)))).join(" ");
}

/** An SVG path through steps, of the commands M, L and C alone. */
function pathOf(steps: readonly Step[], place: Run["place"]): string {
	return steps
		.map((step, index) => {
			const command = step.length === 3 ? "C" : "L";
			return (index === 0 ? "M" : command) + written(step.map((point) => place(...point)));
		})
		.join("");
}

function filled(path: string, colour: string): BorderStroke {
	return { path, width: 0, dashes: [], colour, isFilled: true };
}

/** One shape after another, the first and the last in the corners. */
function repeated(outline: Outline, run: Run, { width, colour }: PageBorder): BorderStroke {
	const length = run.to - run.from;
	const count = Math.max(1, Math.round(length / (width * (1 + GAP))));
	const isTaken = (index: number) =>
		!run.hasCorners && ((index === 0 && run.meets[0]) || (index === count && run.meets[1]));
	const paths = Array.from({ length: count + 1 }, (_, index) => {
		if (isTaken(index)) return "";
		const middle = run.from + (length * index) / count;
		const place = (along: number, out: number) => run.place(middle + along * width, out * width);
		return `${pathOf(outline, place)}Z`;
	});
	return filled(paths.join(""), colour);
}

/** Where a run starts and ends once it goes on by `more` to the outside of the sides that it meets. */
function reachOf({ from, to, meets }: Run, more: number): Point {
	return [from - (meets[0] ? more : 0), to + (meets[1] ? more : 0)];
}

/** Two rows of squares, those of one between those of the other. */
function checks(run: Run, { width, colour }: PageBorder): BorderStroke {
	const [from, to] = reachOf(run, run.hasCorners ? width / 2 : -width / 2);
	const count = Math.max(1, Math.round((to - from) / (width / 2)));
	const step = Math.max(0, to - from) / count;
	const paths = Array.from({ length: count }, (_, index) => {
		const [start, end] = [from + index * step, from + (index + 1) * step];
		const out = index % 2 === 0 ? width / 2 : -width / 2;
		return `${pathOf(lines([start, 0], [end, 0], [end, out], [start, out]), run.place)}Z`;
	});
	return filled(paths.join(""), colour);
}

/** An unbroken line that goes out and in by turns, straight or in waves. */
function winding(run: Run, { width, colour }: PageBorder, isWave: boolean): BorderStroke {
	const thickness = width * THICKNESS;
	const height = (width - thickness) / 2;
	const [from, to] = reachOf(run, height);
	// An even count has it end as far out as it starts, where the next side starts too.
	const count = 2 * Math.max(1, Math.round((to - from) / width));
	const step = (to - from) / count;
	const steps = Array.from({ length: count + 1 }, (_, index): Step => {
		const along = from + index * step;
		const out = index % 2 === 0 ? height : -height;
		if (!isWave || index === 0) return [[along, out]];
		return [
			[along - step / 2, -out],
			[along - step / 2, out],
			[along, out],
		];
	});
	return { path: pathOf(steps, run.place), width: thickness, dashes: [], colour };
}

function artStroke(art: Art, run: Run, border: PageBorder): BorderStroke {
	if (art === "Checks") return checks(run, border);
	const outline = OUTLINES[art];
	return outline === undefined
		? winding(run, border, art === "Wave")
		: repeated(outline, run, border);
}

/** The runs along the sides of a page border. */
function runsOf({ area, sides }: PlacedPageBorder): Readonly<Record<PageSide, Run>> {
	const { left, top, width, height } = area;
	const [right, bottom] = [left + width, top + height];
	const has = (side: PageSide) => sides[side] !== undefined;
	const across = {
		...{ from: left, to: right, hasCorners: true },
		meets: [has("left"), has("right")],
	} as const;
	const down = {
		...{ from: top, to: bottom, hasCorners: false },
		meets: [has("top"), has("bottom")],
	} as const;
	return {
		top: { ...across, place: (along, out) => [along, top - out] },
		bottom: { ...across, place: (along, out) => [along, bottom + out] },
		left: { ...down, place: (along, out) => [left - out, along] },
		right: { ...down, place: (along, out) => [right + out, along] },
	};
}

/** The lines and shapes that a page border is drawn with. */
export function pageBorderStrokes(border: PlacedPageBorder): BorderStroke[] {
	const drawn = PAGE_SIDES.flatMap((side) => {
		const own = border.sides[side];
		return own === undefined ? [] : [[side, own] as const];
	});
	const plain = Object.fromEntries(drawn.filter(([, { art }]) => art === null));
	const runs = runsOf(border);
	const arts = drawn.flatMap(([side, own]) =>
		own.art === null ? [] : [artStroke(own.art, runs[side], own)],
	);
	return [...borderStrokes(border.area, plain), ...arts];
}
