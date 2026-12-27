/** How light a texture is at a pixel, from 0 for its dark colour to 1 for its light one. */
export type Shade = (x: number, y: number) => number;

/** How many pixels a texture has across and down. Every shade repeats after as many. */
export const TEXTURE_SIDE = 128;

const TURN = 2 * Math.PI;

function wrapped(value: number, length: number): number {
	return ((value % length) + length) % length;
}

/** A number from 0 to 1 that looks random and is the same each time for the same place and seed. */
function scatter(seed: number, x: number, y: number): number {
	let mixed = Math.imul(x + 1, 374_761_393) ^ Math.imul(y + 1, 668_265_263);
	mixed = Math.imul(mixed ^ Math.imul(seed + 1, 1_274_126_177), 1_103_515_245);
	mixed = Math.imul(mixed ^ (mixed >>> 15), 2_246_822_519);
	return ((mixed ^ (mixed >>> 13)) >>> 0) / 4_294_967_296;
}

/** Eases a share, so that no edge shows where two patches of noise meet. */
function eased(share: number): number {
	return share * share * (3 - 2 * share);
}

/** Soft patches of random lightness, `across` by `down` of them in a texture. */
export function patches(seed: number, across: number, down: number): Shade {
	const at = (column: number, row: number) =>
		scatter(seed, wrapped(column, across), wrapped(row, down));
	return (x, y) => {
		const [column, row] = [(x / TEXTURE_SIDE) * across, (y / TEXTURE_SIDE) * down];
		const [left, top] = [Math.floor(column), Math.floor(row)];
		const [right, below] = [eased(column - left), eased(row - top)];
		const upper = at(left, top) * (1 - right) + at(left + 1, top) * right;
		const lower = at(left, top + 1) * (1 - right) + at(left + 1, top + 1) * right;
		return upper * (1 - below) + lower * below;
	};
}

/** Shades added up, each as strong as its share. */
export function blend(...parts: readonly (readonly [share: number, shade: Shade])[]): Shade {
	return (x, y) => parts.reduce((sum, [share, shade]) => sum + share * shade(x, y), 0);
}

/** Grains one pixel large. */
export function grain(seed: number): Shade {
	return (x, y) => scatter(seed, wrapped(x, TEXTURE_SIDE), wrapped(y, TEXTURE_SIDE));
}

/** Patches of several sizes on each other, as clouds are. */
export function clouds(seed: number, size = 4): Shade {
	return blend(
		[0.5, patches(seed, size, size)],
		[0.3, patches(seed + 1, 2 * size, 2 * size)],
		[0.2, patches(seed + 2, 4 * size, 4 * size)],
	);
}

/** Light ground with dark spots where grains are among the rarest. */
export function specks(seed: number, count: number, rarity: number): Shade {
	const spots = patches(seed, count, count);
	return (x, y) => (spots(x, y) < rarity ? 0 : 1);
}

/** Threads that go over and under each other, each `width` pixels wide. */
export function weave(width: number): Shade {
	return (x, y) => {
		const isOver = (Math.floor(x / width) + Math.floor(y / width)) % 2 === 0;
		const [along, across] = isOver ? [x, y] : [y, x];
		const round = Math.sin(((wrapped(across, width) + 0.5) / width) * Math.PI);
		const bend = Math.sin(((wrapped(along, width) + 0.5) / width) * Math.PI);
		return 0.2 + 0.5 * round + 0.3 * bend;
	};
}

/** Slanting ribs, `width` pixels wide, as in twill. */
export function twill(width: number): Shade {
	return (x, y) => 0.5 + 0.5 * Math.sin(((x + 2 * y) / width) * TURN);
}

/** Veins that wind through stone. */
export function veins(seed: number, count: number): Shade {
	const bends = clouds(seed);
	return (x, y) => {
		const place = ((x + y) / TEXTURE_SIDE) * count + 5 * bends(x, y);
		return Math.abs(Math.sin(place * Math.PI)) ** 0.5;
	};
}

/** The rings and fibres of a board cut along its trunk. */
export function woodGrain(seed: number, rings: number): Shade {
	const bends = patches(seed, 2, 4);
	const fibres = patches(seed + 1, 4, 64);
	return (x, y) => {
		const place = (y / TEXTURE_SIDE) * rings + 2.5 * bends(x, y);
		const ring = 0.5 + 0.5 * Math.sin(place * TURN);
		return 0.65 * ring + 0.35 * fibres(x, y);
	};
}

/** A round thing on a texture, with its middle and radius in pixels. */
interface Round {
	readonly x: number;
	readonly y: number;
	readonly radius: number;
}

/** Round things, one near the middle of each square of a grid of `count` by `count`. */
function scattered(seed: number, count: number, largest: number): Round[] {
	const step = TEXTURE_SIDE / count;
	return Array.from({ length: count * count }, (_, index) => {
		const [column, row] = [index % count, Math.floor(index / count)];
		const place = (at: number, offset: number) =>
			(at + 0.3 + 0.4 * scatter(seed + offset, column, row)) * step;
		const radius = step * largest * (0.5 + 0.5 * scatter(seed + 2, column, row));
		return { x: place(column, 0), y: place(row, 1), radius };
	});
}

/** How far `from` is to `to` the shorter way round the edge of the texture. */
function shortest(from: number, to: number): number {
	return wrapped(from - to + TEXTURE_SIDE / 2, TEXTURE_SIDE) - TEXTURE_SIDE / 2;
}

/** Draws round things over a ground. `inside` shades each by the place in it, from -1 to 1 across and down. */
function rounds(ground: Shade, things: readonly Round[], inside: Shade): Shade {
	return (x, y) => {
		for (const thing of things) {
			const across = shortest(x, thing.x) / thing.radius;
			const down = shortest(y, thing.y) / thing.radius;
			if (Math.hypot(across, down) <= 1) return inside(across, down);
		}
		return ground(x, y);
	};
}

/** Drops of water, each with a bright spot and a lit lower edge. */
export function drops(seed: number): Shade {
	const ground = blend([0.35, () => 1], [0.15, clouds(seed + 5)]);
	return rounds(ground, scattered(seed, 5, 0.45), (across, down) => {
		if (Math.hypot(across + 0.35, down + 0.4) < 0.22) return 1;
		return 0.2 + 0.35 * (across + down + 1);
	});
}

/** Flowers with six petals around a dark middle. */
export function flowers(seed: number): Shade {
	const ground = blend([0.7, () => 1], [0.2, clouds(seed + 5, 8)]);
	return rounds(ground, scattered(seed, 4, 0.55), (across, down) => {
		const reach = Math.hypot(across, down);
		if (reach < 0.2) return 0;
		const petal = 0.65 + 0.35 * Math.cos(6 * Math.atan2(down, across));
		return reach < petal ? 0.25 + 0.4 * reach : ground(across, down);
	});
}

/** The bones of a fish, from its head on the left to its tail, in shares of half the texture from its middle. */
function isBone(across: number, down: number): boolean {
	const height = 0.42 * Math.cos(across * 1.5);
	const isHead = Math.hypot((across + 0.68) / 0.2, down / 0.24) < 1;
	const isEye = Math.hypot(across + 0.72, down + 0.06) < 0.045;
	const isSpine = Math.abs(down) < 0.03 && Math.abs(across) < 0.75;
	const slant = wrapped(across - 0.4 * Math.abs(down), 0.13);
	const isRib = slant < 0.035 && Math.abs(across) < 0.5 && Math.abs(down) < height;
	const tail = across - 0.62;
	const isTail = tail > 0 && tail < 0.25 && Math.abs(Math.abs(down) - tail * 1.3) < 0.05;
	return (isHead && !isEye) || isSpine || isRib || isTail;
}

/** The print of a fish in stone. */
export function fossil(seed: number): Shade {
	const stone = blend([0.55, () => 1], [0.3, clouds(seed)], [0.15, grain(seed + 3)]);
	const half = TEXTURE_SIDE / 2;
	return (x, y) => stone(x, y) * (isBone(x / half - 1, y / half - 1) ? 0.35 : 1);
}
