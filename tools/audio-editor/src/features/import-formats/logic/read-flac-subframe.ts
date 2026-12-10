import type { BitReader } from "./bit-reader.ts";

/** The fixed predictors' coefficients by order, newest sample first. */
const FIXED = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]];

/** Reads raw residuals of the width the partition gives, all 0 for a width of 0. */
function rawReader(reader: BitReader): () => number {
	const size = reader.bits(5);
	return () => (size === 0 ? 0 : reader.signed(size));
}

/** Reads Rice-coded residuals with `parameter`: a unary quotient, the low bits, then the sign folded into the lowest. */
function riceReader(reader: BitReader, parameter: number): () => number {
	return () => {
		const folded = reader.unary() * 2 ** parameter + reader.bits(parameter);
		return folded % 2 === 0 ? folded / 2 : -(folded + 1) / 2;
	};
}

/** Reads one partition's residuals into `out` from `at`: Rice-coded with `parameter`, or raw when it is the escape code. */
function readPartition(
	reader: BitReader,
	out: Float64Array,
	span: [number, number],
	parameter: { value: number; escape: number },
): void {
	const [from, to] = span;
	const read =
		parameter.value === parameter.escape ? rawReader(reader) : riceReader(reader, parameter.value);
	for (let i = from; i < to; i++) out[i] = read();
}

/** Reads the residuals after the warm-up samples of a block of `size`, partition by partition. */
function readResidual(reader: BitReader, out: Float64Array, order: number): void {
	const width = reader.bits(2) === 0 ? 4 : 5;
	const escapeCode = (1 << width) - 1;
	const partitions = 2 ** reader.bits(4);
	const each = out.length / partitions;
	if (!Number.isInteger(each) || each < order) throw new Error("The FLAC residual is damaged.");
	for (let p = 0; p < partitions; p++) {
		const span: [number, number] = [p === 0 ? order : p * each, (p + 1) * each];
		readPartition(reader, out, span, { value: reader.bits(width), escape: escapeCode });
	}
}

/** Adds the prediction from the previous samples to each residual after the warm-up ones, shifted down by `shift`. */
function predict(samples: Float64Array, coefficients: readonly number[], shift: number): void {
	const order = coefficients.length;
	const scale = 2 ** shift;
	for (let i = order; i < samples.length; i++) {
		let sum = 0;
		for (let j = 0; j < order; j++) sum += (coefficients[j] ?? 0) * (samples[i - 1 - j] ?? 0);
		samples[i] = (samples[i] ?? 0) + Math.floor(sum / scale);
	}
}

/** Reads `order` warm-up samples of `bits` bits. */
function warmUp(reader: BitReader, samples: Float64Array, order: number, bits: number): void {
	for (let i = 0; i < order; i++) samples[i] = reader.signed(bits);
}

/** A fixed-predictor subframe of `order`. */
function readFixed(reader: BitReader, samples: Float64Array, order: number, bits: number): void {
	warmUp(reader, samples, order, bits);
	readResidual(reader, samples, order);
	predict(samples, FIXED[order] ?? [], 0);
}

/** A linear prediction subframe of `order`: its coefficients' precision, shift and values, then the residual. */
function readLpc(reader: BitReader, samples: Float64Array, order: number, bits: number): void {
	warmUp(reader, samples, order, bits);
	const precision = reader.bits(4) + 1;
	const shift = reader.signed(5);
	if (precision === 16 || shift < 0) throw new Error("The FLAC predictor is damaged.");
	const coefficients = Array.from({ length: order }, () => reader.signed(precision));
	readResidual(reader, samples, order);
	predict(samples, coefficients, shift);
}

/** Reads the body of a subframe of `type` into `samples`. */
function readBody(reader: BitReader, samples: Float64Array, type: number, bits: number): void {
	if (type === 0) samples.fill(reader.signed(bits));
	else if (type === 1) warmUp(reader, samples, samples.length, bits);
	else if (type >= 8 && type <= 12) readFixed(reader, samples, type - 8, bits);
	else if (type >= 32) readLpc(reader, samples, type - 31, bits);
	else throw new Error("The FLAC subframe type is reserved.");
}

/**
 * One FLAC subframe of `size` samples at `bits` bits each, as integers: constant, verbatim, fixed
 * prediction or linear prediction, with any wasted low bits put back.
 */
export function readFlacSubframe(reader: BitReader, size: number, bits: number): Float64Array {
	reader.bit();
	const type = reader.bits(6);
	const wasted = reader.bit() === 1 ? reader.unary() + 1 : 0;
	const samples = new Float64Array(size);
	readBody(reader, samples, type, bits - wasted);
	if (wasted > 0) for (let i = 0; i < size; i++) samples[i] = (samples[i] ?? 0) * 2 ** wasted;
	return samples;
}
