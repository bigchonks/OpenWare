import { customSites } from "./custom-outline.ts";
import type { DrawnObject } from "./objects.ts";
import type { PathPoint } from "./outline-path.ts";
import { pathCorners } from "./path-corners.ts";
import { presetOutline } from "./preset-outline.ts";

type Side = "left" | "top" | "right" | "bottom";

/** What the places where connectors join a shape are found from: its size, and its outline as lines through corners. */
interface SiteBox {
	readonly width: number;
	readonly height: number;
	readonly outline: readonly (readonly PathPoint[])[];
}

type Sites = (box: SiteBox) => readonly PathPoint[];

/** The places on a grid of `across` by `down` units over the frame. */
function onGrid(points: readonly PathPoint[], across: number, down = across): Sites {
	return ({ width, height }) =>
		points.map(([x, y]) => [(x * width) / across, (y * height) / down] as const);
}

/** Where a line between two corners crosses a place on one axis, along the other; nowhere for one that does not. */
function crossingOf(from: PathPoint, to: PathPoint, axis: 0 | 1, place: number): number[] {
	const [before, after] = [from[axis] - place, to[axis] - place];
	if (before * after > 0) return [];
	const share = before === after ? 0 : before / (before - after);
	const [start, end] = axis === 0 ? [from[1], to[1]] : [from[0], to[0]];
	return [start + (end - start) * share];
}

/** The first and the last place where the outline crosses the middle of the frame on an axis, or the frame's own sides where it does not. */
function reachOver(box: SiteBox, axis: 0 | 1): { first: number; last: number } {
	const { outline, width, height } = box;
	const [middle, side] = axis === 0 ? [width / 2, height] : [height / 2, width];
	const found = outline.flatMap((corners) =>
		corners.slice(1).flatMap((to, index) => crossingOf(corners[index] ?? to, to, axis, middle)),
	);
	if (found.length === 0) return { first: 0, last: side };
	return { first: Math.min(...found), last: Math.max(...found) };
}

/** Where the outline crosses the middle of the frame last toward one of its sides. */
function middleOf(box: SiteBox, side: Side): PathPoint {
	const [down, across] = [reachOver(box, 0), reachOver(box, 1)];
	const places: Readonly<Record<Side, PathPoint>> = {
		top: [box.width / 2, down.first],
		bottom: [box.width / 2, down.last],
		left: [across.first, box.height / 2],
		right: [across.last, box.height / 2],
	};
	return places[side];
}

function middles(...sides: readonly Side[]): Sites {
	return (box) => sides.map((side) => middleOf(box, side));
}

/** The corners of a shape that is one polygon, clockwise from the one at `start` of its outline. */
function cornersFrom(start: number): Sites {
	return ({ outline }) => {
		const corners = (outline[0] ?? []).slice(0, -1);
		return [...corners.slice(start), ...corners.slice(0, start)];
	};
}

const usualSites = middles("top", "left", "bottom", "right");
const clockwiseSites = middles("right", "bottom", "left", "top");

/** How far from the frame's sides an ellipse lies at 45 degrees, as a share of them. */
const SLANT = (1 - Math.SQRT1_2) / 2;

const ellipseSites = onGrid(
	[
		[0.5, 0],
		[SLANT, SLANT],
		[0, 0.5],
		[SLANT, 1 - SLANT],
		[0.5, 1],
		[1 - SLANT, 1 - SLANT],
		[1, 0.5],
		[1 - SLANT, SLANT],
	],
	1,
);

/** The corners of a triangle, and the middles of its sides. */
const triangleSites: Sites = ({ outline, width, height }) => {
	const peak = outline[0]?.[1]?.[0] ?? width / 2;
	return [
		[peak, 0],
		[peak / 2, height / 2],
		[0, height],
		[peak, height],
		[width, height],
		[(peak + width) / 2, height / 2],
	];
};

const rightTriangleSites = onGrid(
	[
		[0, 0],
		[0, 1],
		[0, 2],
		[1, 2],
		[2, 2],
		[1, 1],
	],
	2,
);

/** The preset shapes whose sites Office Open XML counts clockwise from the right. */
const CLOCKWISE = [
	"accentBorderCallout1",
	"accentBorderCallout2",
	"accentBorderCallout3",
	"accentCallout1",
	"accentCallout2",
	"accentCallout3",
	"borderCallout1",
	"borderCallout2",
	"borderCallout3",
	"callout1",
	"callout2",
	"callout3",
	"actionButtonBackPrevious",
	"actionButtonBeginning",
	"actionButtonBlank",
	"actionButtonDocument",
	"actionButtonEnd",
	"actionButtonForwardNext",
	"actionButtonHelp",
	"actionButtonHome",
	"actionButtonInformation",
	"actionButtonMovie",
	"actionButtonReturn",
	"actionButtonSound",
	"pie",
	"round2DiagRect",
	"round2SameRect",
	"snip1Rect",
	"snip2DiagRect",
	"snip2SameRect",
	"snipRoundRect",
];

/** The round preset shapes, which also have sites halfway between those of their sides. */
const ROUND = [
	"ellipse",
	"donut",
	"noSmoking",
	"smileyFace",
	"flowChartConnector",
	"flowChartOr",
	"flowChartSummingJunction",
];

/** The sites of preset shapes in the order in which Office Open XML counts them. Any other has the usual ones. */
const SITES: ReadonlyMap<string, Sites> = new Map([
	...CLOCKWISE.map((name) => [name, clockwiseSites] as const),
	...ROUND.map((name) => [name, ellipseSites] as const),
	["triangle", triangleSites],
	["rtTriangle", rightTriangleSites],
	["hexagon", cornersFrom(3)],
]);

/** The places where connectors join an object, from the top-left corner of its frame before it is flipped or turned, in the order that files count them. */
export function connectionSites(object: DrawnObject): readonly PathPoint[] {
	const { width, height, geometry } = object;
	if (geometry.custom !== undefined) return customSites(geometry.custom, { width, height });
	const parts = presetOutline({ ...geometry, width, height });
	const outline = parts.flatMap(({ path }) => pathCorners(path));
	return (SITES.get(geometry.preset) ?? usualSites)({ width, height, outline });
}
