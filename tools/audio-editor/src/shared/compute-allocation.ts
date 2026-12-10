import { celtMode } from "./celt-mode.ts";

/** Bits are counted in eighths: shift by this to turn whole bits into eighths. */
const BITRES = 3;
const EIGHTH = 1 << BITRES;
/** How finely the allocation interpolates between two vectors: in 64ths. */
const INTERPOLATION_STEPS = 6;
/** The offset of the fine energy share, in eighths of a bit per bin. */
const FINE_OFFSET = 21;
const MAX_FINE_BITS = 8;
/** log2 of 1 to 24, in eighth bits, rounded up: the cost of coding the intensity band. */
const LOG2_FRACTIONS = [
	0, 8, 13, 16, 19, 21, 23, 24, 26, 27, 28, 29, 30, 31, 32, 32, 33, 34, 34, 35, 36, 36, 37, 37,
];

/** How the allocation's choices are coded: the encoder makes and writes them, the decoder reads them. */
export interface AllocationCoder {
	/** Codes whether band `band`, with `bits` eighth bits and `width` bins of each short block, is the highest coded. */
	keep(band: number, bits: number, width: number): boolean;
	/** Codes the first band of intensity stereo, below `bands`. */
	intensity(bands: number): number;
	/** Codes whether the bands below the intensity band code each channel on its own. */
	dualStereo(): boolean;
}

/** What the allocation shares out: the eighth bits, the trim from 0 to 10, the frame's size and channels, its bands, and each band's boost and cap. */
export interface AllocationRequest {
	total: number;
	trim: number;
	lm: number;
	channels: number;
	/** The bands coded, from band 0. */
	end: number;
	offsets: readonly number[];
	caps: readonly number[];
}

/** How a frame's bits are shared out among its bands. */
export interface Allocation {
	/** The bands that get pulses; the bands above are filled from the ones below. */
	codedBands: number;
	/** The eighth bits left after sharing out, which the bands' coding passes on. */
	balance: number;
	/** The eighth bits of each band's shape. */
	pulses: number[];
	/** The fine energy bits of each band, per channel. */
	fineBits: number[];
	/** Which bands get a bit left at the end of the frame first: 0 before 1. */
	finePriority: number[];
	/** The first band of intensity stereo, and whether the bands below it are coded channel by channel. */
	intensity: number;
	dualStereo: boolean;
}

/** The request with what every step reads: each band's width in short-block bins and its threshold, the least worth coding. */
interface Plan extends AllocationRequest {
	widths: number[];
	thresholds: number[];
	floor: number;
}

function planOf(request: AllocationRequest): Plan {
	const { edges } = celtMode();
	const widths = Array.from(
		{ length: request.end },
		(_, j) => (edges[j + 1] ?? 0) - (edges[j] ?? 0),
	);
	const thresholds = widths.map((width) =>
		Math.max(request.channels << BITRES, (((3 * width) << request.lm) << BITRES) >> 4),
	);
	return { ...request, widths, thresholds, floor: request.channels << BITRES };
}

/** The trim's shift of bits from high bands to low ones, or back, for each band; one-bin bands get a bit less. */
function trimOffsets(plan: Plan): number[] {
	const { channels, trim, lm, end } = plan;
	return plan.widths.map((width, j) => {
		const offset = (channels * width * (trim - 5 - lm) * (end - j - 1) * (1 << (lm + BITRES))) >> 6;
		return width << lm === 1 ? offset - (channels << BITRES) : offset;
	});
}

/** The eighth bits allocation vector `vector` gives band `j`, or its cap past the last vector, moved by the trim unless it is nothing. */
function vectorBits(plan: Plan, vector: number, j: number, trims: readonly number[]): number {
	const { allocation, edges } = celtMode();
	const bands = edges.length - 1;
	const share = allocation[vector * bands + j] ?? 0;
	const beyond = vector * bands >= allocation.length;
	const bits = beyond
		? (plan.caps[j] ?? 0)
		: ((plan.channels * (plan.widths[j] ?? 0) * share) << plan.lm) >> 2;
	return bits > 0 ? Math.max(0, bits + (trims[j] ?? 0)) : 0;
}

/**
 * The eighth bits that `bits` would use: from the top band down, bands under their threshold get
 * one bit per channel or nothing until one reaches it, and from there every band gets its bits up to its cap.
 */
function allocated(plan: Plan, bits: (band: number) => number): number {
	let sum = 0;
	let reached = false;
	for (let j = plan.end - 1; j >= 0; j--) {
		const value = bits(j);
		reached ||= value >= (plan.thresholds[j] ?? 0);
		if (reached) sum += Math.min(value, plan.caps[j] ?? 0);
		else if (value >= plan.floor) sum += plan.floor;
	}
	return sum;
}

/** The highest allocation vector whose bits, with the boosts, fit in `total`, found by bisection. */
function fittingVector(plan: Plan, total: number, trims: readonly number[]): number {
	const vectors = celtMode().allocation.length / (celtMode().edges.length - 1);
	let low = 1;
	let high = vectors - 1;
	while (low <= high) {
		const middle = (low + high) >> 1;
		const bits = (j: number) => vectorBits(plan, middle, j, trims) + (plan.offsets[j] ?? 0);
		if (allocated(plan, bits) > total) high = middle - 1;
		else low = middle + 1;
	}
	return low - 1;
}

/** The fraction, in 64ths, of the way from `base` to `base + extra` whose bits fit in `total`. */
function fittingFraction(plan: Plan, [base, extra]: number[][], total: number): number {
	let low = 0;
	let high = 1 << INTERPOLATION_STEPS;
	for (let step = 0; step < INTERPOLATION_STEPS; step++) {
		const middle = (low + high) >> 1;
		const bits = (j: number) =>
			(base?.[j] ?? 0) + ((middle * (extra?.[j] ?? 0)) >> INTERPOLATION_STEPS);
		if (allocated(plan, bits) > total) high = middle;
		else low = middle;
	}
	return low;
}

/** Each band's bits as `allocated` counts them, from what `wanted` gives it. */
function bandBits(plan: Plan, wanted: (band: number) => number): number[] {
	const bits = new Array<number>(plan.end).fill(0);
	let reached = false;
	for (let j = plan.end - 1; j >= 0; j--) {
		const value = wanted(j);
		reached ||= value >= (plan.thresholds[j] ?? 0);
		const kept = reached ? value : value >= plan.floor ? plan.floor : 0;
		bits[j] = Math.min(kept, plan.caps[j] ?? 0);
	}
	return bits;
}

/** The state of the search for the bands worth coding, from the top band down. */
interface Skipping {
	bits: number[];
	used: number;
	total: number;
	/** The bits held back for coding the intensity band, which shrink as bands are dropped. */
	intensityReserve: number;
}

/** The eighth bits left to share once each coded band below `coded` has its bits, spread evenly per short-block bin. */
function share(left: number, coded: number): { perBin: number; rest: number } {
	const span = celtMode().edges[coded] ?? 0;
	const perBin = Math.floor(left / span);
	return { perBin, rest: left - span * perBin };
}

/** The eighth bits the top coded band `j` would have with its share of what is left, if the bands above it are dropped. */
function availableTo(state: Skipping, j: number): number {
	const { edges } = celtMode();
	const { perBin, rest } = share(state.total - state.used, j + 1);
	const [start = 0, end = 0] = [edges[j], edges[j + 1]];
	return (state.bits[j] ?? 0) + perBin * (end - start) + Math.max(rest - start, 0);
}

/** Drops band `j` from the coded bands: it keeps one bit per channel, for its fine energy, if it can. */
function dropBand(state: Skipping, j: number, available: number, floor: number): void {
	state.used -= (state.bits[j] ?? 0) + state.intensityReserve;
	if (state.intensityReserve > 0) state.intensityReserve = LOG2_FRACTIONS[j] ?? 0;
	state.used += state.intensityReserve;
	state.bits[j] = available >= floor ? floor : 0;
	state.used += state.bits[j] ?? 0;
}

/** Whether band `j` is the highest coded, coding the choice where the band could be coded; a band not kept is dropped. */
function keepsBand(plan: Plan, state: Skipping, coder: AllocationCoder, j: number): boolean {
	const { edges } = celtMode();
	let available = availableTo(state, j);
	if (available >= Math.max(plan.thresholds[j] ?? 0, plan.floor + EIGHTH)) {
		if (coder.keep(j, available, (edges[j + 1] ?? 0) - (edges[j] ?? 0))) return true;
		state.used += EIGHTH;
		available -= EIGHTH;
	}
	dropBand(state, j, available, plan.floor);
	return false;
}

/** Decides from the top band down how many bands to code, coding a skip flag where a band could be coded; bands up to `skipStart` are always coded. */
function codedBandCount(plan: Plan, state: Skipping, coder: AllocationCoder, skipStart: number) {
	for (let j = plan.end - 1; j > skipStart; j--) {
		if (keepsBand(plan, state, coder, j)) return j + 1;
	}
	return skipStart + 1;
}

/** Shares the bits left over among the coded bands: evenly per bin, then what remains from the lowest band up. */
function spreadLeftOver(bits: number[], coded: number, left: number): void {
	const { edges } = celtMode();
	const { perBin, rest } = share(left, coded);
	let remaining = rest;
	for (let j = 0; j < coded; j++) {
		const width = (edges[j + 1] ?? 0) - (edges[j] ?? 0);
		const extra = Math.min(remaining, width);
		bits[j] = (bits[j] ?? 0) + perBin * width + extra;
		remaining -= extra;
	}
}

/** What splitting a coded band's bits needs to know of the band beyond the plan: its stereo coding. */
interface Stereo {
	intensity: number;
	dualStereo: boolean;
}

/** The degrees of freedom of band `j`'s fine energy: its bins times the channels, one more for a jointly coded stereo band. */
function freedom(plan: Plan, j: number, stereo: Stereo): number {
	const bins = (plan.widths[j] ?? 0) << plan.lm;
	const joint = plan.channels === 2 && bins > 2 && !stereo.dualStereo && j < stereo.intensity;
	return plan.channels * bins + (joint ? 1 : 0);
}

/** The fine energy bits of a coded band holding `bits`, and whether it gets a final bit first. */
function fineSplit(
	plan: Plan,
	j: number,
	bits: number,
	stereo: Stereo,
): { fine: number; priority: number } {
	const { logN } = celtMode();
	const den = freedom(plan, j, stereo);
	const perBinLog = den * ((logN[j] ?? 0) + (plan.lm << BITRES));
	let offset = (perBinLog >> 1) - den * FINE_OFFSET;
	if ((plan.widths[j] ?? 0) << plan.lm === 2) offset += (den << BITRES) >> 2;
	if (bits + offset < (den * 2) << BITRES) offset += perBinLog >> 2;
	else if (bits + offset < (den * 3) << BITRES) offset += perBinLog >> 3;
	const rounded = Math.floor(Math.max(0, bits + offset + (den << (BITRES - 1))) / den) >> BITRES;
	const capped =
		plan.channels * rounded > bits >> BITRES ? (bits >> (plan.channels - 1)) >> BITRES : rounded;
	const fine = Math.min(capped, MAX_FINE_BITS);
	return { fine, priority: fine * (den << BITRES) >= bits + offset ? 1 : 0 };
}

/** How one coded band's bits split: its shape's bits, its fine energy bits and priority, and the excess it passes on. */
interface BandSplit {
	shape: number;
	fine: number;
	priority: number;
	excess: number;
}

/** A band of one bin per channel: all its bits but a sign bit per channel go on, none to fine energy. */
function singleBinSplit(plan: Plan, bit: number): BandSplit {
	const excess = Math.max(0, bit - (plan.channels << BITRES));
	return { shape: bit - excess, fine: 0, priority: 1, excess };
}

/** Whether band `j` holds more than one bin per channel. */
const multiBinBand = (plan: Plan, j: number) => (plan.widths[j] ?? 0) << plan.lm > 1;

/** A band of more bins: its bits up to its cap split between fine energy and its shape, the rest its excess. */
function capSplit(plan: Plan, j: number, bit: number, stereo: Stereo): BandSplit {
	const excess = Math.max(bit - (plan.caps[j] ?? 0), 0);
	const { fine, priority } = fineSplit(plan, j, bit - excess, stereo);
	return { shape: bit - excess - ((plan.channels * fine) << BITRES), fine, priority, excess };
}

/** Spends a band's excess on more fine energy, as far as it goes, passing on what is still left. */
function spendExcess(plan: Plan, split: BandSplit, balance: number): BandSplit {
	const extraFine = Math.min(
		split.excess >> (plan.channels - 1 + BITRES),
		MAX_FINE_BITS - split.fine,
	);
	const extraBits = (extraFine * plan.channels) << BITRES;
	return {
		shape: split.shape,
		fine: split.fine + extraFine,
		priority: Number(extraBits >= split.excess - balance),
		excess: split.excess - extraBits,
	};
}

/**
 * Splits coded band `j`'s bits, with the `balance` the band below passed on, between fine energy
 * and its shape; bits above its cap go to more fine energy, and what is still left passes on.
 */
function splitBand(
	plan: Plan,
	j: number,
	[bits = 0, balance = 0]: number[],
	stereo: Stereo,
): BandSplit {
	const bit = bits + balance;
	const split = multiBinBand(plan, j) ? capSplit(plan, j, bit, stereo) : singleBinSplit(plan, bit);
	return split.excess > 0 ? spendExcess(plan, split, balance) : split;
}

/** Splits each coded band's bits between fine energy and its shape; the skipped bands put all their bits into fine energy. */
function splitFine(plan: Plan, bits: number[], coded: number, stereo: Stereo): Allocation {
	const fineBits = bits.map((value) => (value >> (plan.channels - 1)) >> BITRES);
	const finePriority = fineBits.map((fine): number => (fine < 1 ? 1 : 0));
	let balance = 0;
	for (let j = 0; j < coded; j++) {
		const split = splitBand(plan, j, [bits[j] ?? 0, balance], stereo);
		[bits[j], fineBits[j], finePriority[j]] = [split.shape, split.fine, split.priority];
		balance = split.excess;
	}
	const pulses = bits.map((value, j) => (j < coded ? value : 0));
	return { codedBands: coded, balance, pulses, fineBits, finePriority, ...stereo };
}

/** The bits held back from the total for the skip flag, and for stereo the intensity band and dual stereo flag. */
function reserves(plan: Plan, total: number) {
	const skip = total >= EIGHTH ? EIGHTH : 0;
	const intensity = plan.channels === 2 ? (LOG2_FRACTIONS[plan.end] ?? 0) : 0;
	const fits = intensity <= total - skip;
	const left = total - skip - (fits ? intensity : 0);
	const dual = fits && intensity > 0 && left >= EIGHTH ? EIGHTH : 0;
	return { skip, intensity: fits ? intensity : 0, dual, left: left - dual };
}

/** The bits of the two allocation vectors around the budget, with the boosts, and the last band boosted. */
function interpolationBounds(plan: Plan, total: number) {
	const trims = trimOffsets(plan);
	const low = fittingVector(plan, total, trims);
	const offset = (j: number) => plan.offsets[j] ?? 0;
	const base = plan.widths.map(
		(_, j) => vectorBits(plan, low, j, trims) + (low > 0 ? offset(j) : 0),
	);
	const top = plan.widths.map((_, j) => vectorBits(plan, low + 1, j, trims) + offset(j));
	const extra = top.map((bits, j) => Math.max(0, bits - (base[j] ?? 0)));
	const skipStart = plan.offsets.reduce(
		(last, boost, j) => (boost > 0 && j < plan.end ? j : last),
		0,
	);
	return { base, extra, skipStart };
}

/** Codes the intensity band and dual stereo flag where their bits were held back. */
function codeStereo(state: Skipping, coder: AllocationCoder, coded: number, dualReserve: number) {
	const intensity = state.intensityReserve > 0 ? coder.intensity(coded + 1) : 0;
	if (intensity <= 0) state.total += dualReserve;
	const dualStereo = intensity > 0 && dualReserve > 0 ? coder.dualStereo() : false;
	return { intensity, dualStereo };
}

/**
 * Shares a frame's bits among its bands as libopus's clt_compute_allocation does, the same in the
 * encoder and the decoder: interpolates between the two allocation vectors around the budget,
 * decides the bands to code, coding their skip flags and the stereo parameters, and splits each
 * band's bits between fine energy and shape.
 */
export function computeAllocation(coder: AllocationCoder, request: AllocationRequest): Allocation {
	const plan = planOf(request);
	const held = reserves(plan, Math.max(request.total, 0));
	const { base, extra, skipStart } = interpolationBounds(plan, held.left);
	const fraction = fittingFraction(plan, [base, extra], held.left);
	const bits = bandBits(
		plan,
		(j) => (base[j] ?? 0) + ((fraction * (extra[j] ?? 0)) >> INTERPOLATION_STEPS),
	);
	const used = bits.reduce((sum, value) => sum + value, 0);
	const state = { bits, used, total: held.left, intensityReserve: held.intensity };
	const coded = codedBandCount(plan, state, coder, skipStart);
	if (coded === skipStart + 1) state.total += held.skip;
	const stereo = codeStereo(state, coder, coded, held.dual);
	spreadLeftOver(bits, coded, state.total - state.used);
	return splitFine(plan, bits, coded, stereo);
}
