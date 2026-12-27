import { delayedShare } from "../../../shared/delayed-share.ts";
import type { Moment } from "../../../shared/mask-outlines.ts";
import { noise } from "../../../shared/noise.ts";
import { type Point, polygonPath } from "../../../shared/polygon-path.ts";
import { tileOutlines } from "../../../shared/tile-outlines.ts";
import { type Drawing, type Piece, type PieceLook, piece } from "./piece.ts";
import { rectanglePath } from "./rectangle-path.ts";

const STRIPS = 10;
/** How many groups the tiles of a slide move in. Each group is a copy of the slide. */
const GROUPS = 10;

const TILE: readonly Point[] = [
	[-1.02, -1.02],
	[1.02, -1.02],
	[1.02, 1.02],
	[-1.02, 1.02],
];

/** The path of one of the upright strips of a slide. */
function strip({ width, height }: Moment, index: number): string {
	const each = width / STRIPS;
	return rectanglePath({ left: index * each, top: 0, width: each + 0.5, height });
}

/** The path of the tiles of a slide that are in a group, as `groupOf` tells from their place. */
function tilesOf(
	moment: Moment,
	group: number,
	groupOf: (index: number, middle: Point) => number,
): string {
	const tiles = tileOutlines(moment, {
		columns: 24,
		rows: 14,
		corners: TILE,
		sizeOf: (index, middle) =>
			Number(Math.min(GROUPS - 1, Math.floor(groupOf(index, middle) * GROUPS)) === group),
	});
	return tiles.map(polygonPath).join("");
}

function times<Item>(count: number, make: (index: number) => Item): Item[] {
	return Array.from({ length: count }, (_, index) => make(index));
}

/** The slide before is blown off as cloth, strip by strip. `lift` is how far it waves, as a share of its height. */
function blown(moment: Moment, lift: number): Piece[] {
	const { share, width, height, options } = moment;
	const way = options.has("Right") ? 1 : -1;
	const cloth = times(STRIPS, (index) => {
		const place = way > 0 ? STRIPS - 1 - index : index;
		const gone = delayedShare(share, place / STRIPS, 0.8);
		const wave = Math.sin(place * 0.9 + share * 8) * Math.sin(share * Math.PI);
		return piece("before", {
			path: strip(moment, index),
			transform: `translate(${way * gone ** 2 * width * 1.1}px, ${wave * lift * height}px) skewY(${wave * 6}deg)`,
			light: 1 - Math.abs(wave) * 0.3,
		});
	});
	return [piece("after"), ...cloth];
}

/** The quarters of the slide before spin away to the corners, and those of the slide after spin in. */
const prestige: Drawing = ({ share, width, height }) => {
	const quarter = (sheet: "before" | "after", index: number) => {
		const [column, row] = [index % 2, Math.floor(index / 2)];
		const away = sheet === "before" ? share : 1 - share;
		const [x, y] = [(column - 0.5) * away * width * 0.5, (row - 0.5) * away * height * 0.5];
		return piece(sheet, {
			path: rectanglePath({
				left: (column * width) / 2,
				top: (row * height) / 2,
				width: width / 2 + 0.5,
				height: height / 2 + 0.5,
			}),
			transform: `translate(${x}px, ${y}px) rotate(${away * 90}deg) scale(${1 - away})`,
			opacity: 1 - away ** 3,
		});
	};
	return [
		...times(4, (index) => quarter("after", index)),
		...times(4, (index) => quarter("before", index)),
	];
};

/** The corners that the shards of a broken slide meet in: those of a grid, moved but at the slide's edges. */
function crack({ width, height }: Moment, column: number, row: number): Point {
	const seed = row * 5 + column;
	const isEdge = [column % 4 === 0, row % 3 === 0];
	const x = column + (isEdge[0] ? 0 : (noise(seed) - 0.5) * 0.7);
	const y = row + (isEdge[1] ? 0 : (noise(seed + 50) - 0.5) * 0.7);
	return [(x / 4) * width, (y / 3) * height];
}

/** The slide before breaks into shards that fly past the eye. */
const fracture: Drawing = (moment) => {
	const { share, width, height } = moment;
	const shards = times(12, (index) => {
		const [column, row] = [index % 4, Math.floor(index / 4)];
		const corners = [
			crack(moment, column, row),
			crack(moment, column + 1, row),
			crack(moment, column + 1, row + 1),
			crack(moment, column, row + 1),
		];
		const [x, y] = [(column - 1.5) * share * width * 0.4, (row - 1) * share * height * 0.5];
		const spin = (noise(index) - 0.5) * 240 * share;
		return piece("before", {
			path: polygonPath(corners),
			transform: `perspective(${width * 2}px) translate3d(${x}px, ${y}px, ${share * width * noise(index + 20)}px) rotate3d(1, 0.6, 0.3, ${spin}deg)`,
			origin: `${((column + 0.5) / 4) * 100}% ${((row + 0.5) / 3) * 100}%`,
			opacity: 1 - share ** 3,
		});
	});
	return [piece("after"), ...shards];
};

/** The slide before is crumpled to a ball that drops. */
const crush: Drawing = ({ share, width, height }) => {
	const [crumple, drop] = [Math.min(1, share * 1.5), Math.max(0, share * 3 - 2)];
	const corners = times(28, (index): Point => {
		const angle = (index / 28) * 2 * Math.PI;
		const [x, y] = [Math.cos(angle), Math.sin(angle)];
		const edge = 1 / Math.max(Math.abs(x), Math.abs(y));
		const ball = 0.55 + noise(index) * 0.2;
		const reach = (edge + (ball - edge) * crumple) / 2;
		return [(0.5 + x * reach) * width, (0.5 + y * reach) * height];
	});
	return [
		piece("after"),
		piece("before", {
			path: polygonPath(corners),
			transform: `translateY(${drop ** 2 * height}px) rotate(${crumple * 40}deg) scale(${1 - crumple * 0.7})`,
			light: 1 - crumple * 0.3,
		}),
	];
};

/** The slide before is drawn into a whirl, first where the slide after comes from. */
const vortex: Drawing = (moment) => {
	const { share, from } = moment;
	const whirl = times(GROUPS, (group) => {
		const gone = delayedShare(share, group / GROUPS, 1);
		return piece("before", {
			path: tilesOf(moment, group, (index, [x, y]) => {
				const way = 0.5 - (x - 0.5) * from.x - (y - 0.5) * from.y;
				return way * 0.7 + noise(index) * 0.3;
			}),
			transform: `rotate(${gone * 270}deg) scale(${1 - gone})`,
			opacity: 1 - gone ** 2,
		});
	});
	return [piece("after"), ...whirl];
};

/** The slide before is torn to strips or particles that scatter, and those of the slide after come together. */
const shred: Drawing = (moment) => {
	const { share, width, options } = moment;
	const isStrips = options.has("Strips");
	const depth = options.has("In") ? -1 : 0.6;
	const [outgoing, incoming] = [Math.min(1, share * 2), Math.max(0, share * 2 - 1)];
	const scrap = (index: number, away: number): PieceLook => {
		const x = (noise(index) - 0.5) * away * width * 0.6;
		const z = depth * (0.5 + noise(index + 30)) * away * width;
		return {
			path: isStrips ? strip(moment, index) : tilesOf(moment, index, noise),
			transform: `perspective(${width * 2}px) translate3d(${x}px, 0, ${z}px) rotateY(${isStrips ? away * 80 : 0}deg)`,
			opacity: 1 - away,
		};
	};
	return [
		...times(GROUPS, (index) => piece("after", scrap(index, 1 - incoming))),
		...times(GROUPS, (index) => piece("before", scrap(index, outgoing))),
	];
};

const DRAWINGS: Readonly<Record<string, Drawing>> = {
	Drape: (moment) => blown(moment, 0.04),
	Wind: (moment) => blown(moment, 0.12),
	Prestige: prestige,
	Fracture: fracture,
	Crush: crush,
	Vortex: vortex,
	Shred: shred,
};

/** Draws the transition named `name` if it is one that takes the slides apart. */
export function scatteredDrawing(name: string): Drawing | undefined {
	return DRAWINGS[name];
}
