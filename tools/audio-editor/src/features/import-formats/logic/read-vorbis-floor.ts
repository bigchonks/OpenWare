import type { LsbReader } from "./lsb-reader.ts";
import type { VorbisCodebook } from "./read-vorbis-codebook.ts";

/** A floor of type 1 from the setup header: it decodes a packet's curve for one channel. */
export interface VorbisFloor {
	/** The curve of `n` values the packet codes, or undefined when the channel is silent in it. */
	curve(reader: LsbReader, books: readonly VorbisCodebook[], n: number): Float64Array | undefined;
}

/** A class of partitions: its dimensions, subclass bits, master book and subclass books (-1 for none). */
interface FloorClass {
	dimensions: number;
	subclassBits: number;
	masterBook: number;
	subBooks: number[];
}

interface FloorSetup {
	partitionClasses: number[];
	classes: FloorClass[];
	multiplier: number;
	/** The x position of each point, the first two at 0 and the end of the range. */
	xs: number[];
}

/** The amplitude ranges of the four multipliers. */
const RANGES = [256, 128, 86, 64];

/** The number of bits needed to hold `value`. */
const ilog = (value: number) => (value <= 0 ? 0 : Math.floor(Math.log2(value)) + 1);

/** The floor's dB scale: 256 equal steps from about -140 dB, 1.0649863e-7, up to 0 dB. */
const INVERSE_DB = Float64Array.from({ length: 256 }, (_, i) => 1.0649863e-7 ** ((255 - i) / 255));

function readClass(reader: LsbReader): FloorClass {
	const dimensions = reader.bits(3) + 1;
	const subclassBits = reader.bits(2);
	const masterBook = subclassBits > 0 ? reader.bits(8) : -1;
	const subBooks = Array.from({ length: 1 << subclassBits }, () => reader.bits(8) - 1);
	return { dimensions, subclassBits, masterBook, subBooks };
}

function readSetup(reader: LsbReader): FloorSetup {
	const partitionClasses = Array.from({ length: reader.bits(5) }, () => reader.bits(4));
	const classCount = partitionClasses.length === 0 ? 0 : Math.max(...partitionClasses) + 1;
	const classes = Array.from({ length: classCount }, () => readClass(reader));
	const multiplier = reader.bits(2) + 1;
	const rangeBits = reader.bits(4);
	const xs = [0, 1 << rangeBits];
	for (const index of partitionClasses) {
		const dimensions = classes[index]?.dimensions ?? 0;
		for (let j = 0; j < dimensions; j++) xs.push(reader.bits(rangeBits));
	}
	return { partitionClasses, classes, multiplier, xs };
}

const valueAt = (values: ArrayLike<number>, i: number) => values[i] ?? 0;

/** The amplitude range of the floor's multiplier. */
const rangeOf = (setup: FloorSetup) => valueAt(RANGES, setup.multiplier - 1) || 256;

/** The scalar entry book `book` codes next; a damaged packet reads as 0. */
function scalar(reader: LsbReader, book: VorbisCodebook | undefined): number {
	return book?.code.decode(reader.bit) ?? 0;
}

/** The y values of one partition of class `floorClass`: its master book picks a subclass book for each. */
function readPartition(
	reader: LsbReader,
	floorClass: FloorClass,
	books: readonly VorbisCodebook[],
): number[] {
	const { subclassBits, dimensions } = floorClass;
	const mask = (1 << subclassBits) - 1;
	let value = subclassBits > 0 ? scalar(reader, books[floorClass.masterBook]) : 0;
	return Array.from({ length: dimensions }, () => {
		const book = floorClass.subBooks[value & mask] ?? -1;
		value >>= subclassBits;
		return book >= 0 ? scalar(reader, books[book]) : 0;
	});
}

/** The raw y values of the packet's points, or undefined when the floor is unused. */
function readYs(reader: LsbReader, setup: FloorSetup, books: readonly VorbisCodebook[]) {
	if (reader.bit() === 0) return undefined;
	const width = ilog(rangeOf(setup) - 1);
	const ys = [reader.bits(width), reader.bits(width)];
	for (const index of setup.partitionClasses) {
		const floorClass = setup.classes[index];
		if (floorClass !== undefined) ys.push(...readPartition(reader, floorClass, books));
	}
	return reader.ended ? undefined : ys;
}

/** The y of the line from (x0, y0) to (x1, y1) at x, as the integer line drawing finds it. */
function renderPoint([x0 = 0, y0 = 0, x1 = 0, y1 = 0]: number[], x: number): number {
	const dy = y1 - y0;
	const offset = Math.trunc((Math.abs(dy) * (x - x0)) / (x1 - x0));
	return dy < 0 ? y0 - offset : y0 + offset;
}

/** The neighbours of point `i` among the earlier points: the nearest below its x and the nearest above. */
function neighbours(xs: readonly number[], i: number): [number, number] {
	const x = valueAt(xs, i);
	let [low, high] = [0, 1];
	for (let j = 0; j < i; j++) {
		const value = valueAt(xs, j);
		if (value < x && value > valueAt(xs, low)) low = j;
		if (value > x && value < valueAt(xs, high)) high = j;
	}
	return [low, high];
}

/** A coded y value turned into the point's final y, around the prediction from its neighbours. */
function unwrap(value: number, predicted: number, range: number): number {
	const [high, low] = [range - predicted, predicted];
	const room = Math.min(high, low) * 2;
	if (value >= room) return high > low ? value - low + predicted : predicted - value + high - 1;
	return value % 2 === 1 ? predicted - (value + 1) / 2 : predicted + value / 2;
}

/** The final y of point `i` from its coded value and its neighbours', marking it and them drawn when it is coded. */
function finalY(
	setup: FloorSetup,
	ys: number[],
	points: { finals: number[]; used: boolean[] },
	i: number,
): void {
	const [low, high] = neighbours(setup.xs, i);
	const { finals, used } = points;
	const line = [
		valueAt(setup.xs, low),
		valueAt(finals, low),
		valueAt(setup.xs, high),
		valueAt(finals, high),
	];
	const predicted = renderPoint(line, valueAt(setup.xs, i));
	const value = valueAt(ys, i);
	used[i] = value !== 0;
	if (value !== 0) [used[low], used[high]] = [true, true];
	finals[i] = value === 0 ? predicted : unwrap(value, predicted, rangeOf(setup));
}

/** Each point's final y, and whether it is drawn: points coded as 0 that no neighbour needs are skipped. */
function finalYs(setup: FloorSetup, ys: number[]): { finals: number[]; used: boolean[] } {
	const points = { finals: [valueAt(ys, 0), valueAt(ys, 1)], used: [true, true] };
	for (let i = 2; i < setup.xs.length; i++) finalY(setup, ys, points, i);
	return points;
}

/** Draws the integer line from (x0, y0) up to x1 into `out`, as the specification's render_line does. */
function renderLine(out: Int32Array, [x0 = 0, y0 = 0, x1 = 0, y1 = 0]: number[]): void {
	const dy = y1 - y0;
	const adx = x1 - x0;
	const base = Math.trunc(dy / adx);
	const step = dy < 0 ? base - 1 : base + 1;
	const ady = Math.abs(dy) - Math.abs(base) * adx;
	let [y, error] = [y0, 0];
	if (x0 < out.length) out[x0] = y;
	for (let x = x0 + 1; x < Math.min(x1, out.length); x++) {
		error += ady;
		const over = error >= adx;
		if (over) error -= adx;
		y += over ? step : base;
		out[x] = y;
	}
}

/** The curve through the used points in x order, each y times the multiplier, held level after the last. */
function render(
	setup: FloorSetup,
	points: { finals: number[]; used: boolean[] },
	n: number,
): Float64Array {
	const { xs, multiplier } = setup;
	const order = xs.map((_, i) => i).sort((a, b) => valueAt(xs, a) - valueAt(xs, b));
	const drawn = order.slice(1).filter((i) => points.used[i]);
	const levels = new Int32Array(n);
	let [lx, ly] = [0, valueAt(points.finals, order[0] ?? 0) * multiplier];
	for (const i of drawn) {
		const [hx, hy] = [valueAt(xs, i), valueAt(points.finals, i) * multiplier];
		renderLine(levels, [lx, ly, hx, hy]);
		[lx, ly] = [hx, hy];
	}
	if (lx < n) levels.fill(ly, lx);
	const curve = new Float64Array(n);
	for (let i = 0; i < n; i++)
		curve[i] = valueAt(INVERSE_DB, Math.max(0, Math.min(255, valueAt(levels, i))));
	return curve;
}

/** A floor of type 1 of the setup header; type 0 floors, which no encoder has made since 2002, cannot be read. */
export function readVorbisFloor(reader: LsbReader): VorbisFloor {
	if (reader.bits(16) !== 1) throw new Error("Vorbis floors of type 0 cannot be read.");
	const setup = readSetup(reader);
	return {
		curve: (packet, books, n) => {
			const ys = readYs(packet, setup, books);
			if (ys === undefined) return undefined;
			return render(setup, finalYs(setup, ys), n);
		},
	};
}
