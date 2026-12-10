import type { BitWriter } from "./bit-writer.ts";
import { type RicePlan, ricePlan } from "./rice-plan.ts";

/** How subframes are coded: the sample size, the highest fixed predictor and partition orders to try, and whether a constant subframe may be used. */
export interface SubframeOptions {
	bitsPerSample: number;
	maxPredictor: number;
	maxPartition: number;
	constant: boolean;
}

/** The residuals of FLAC's fixed predictor of `order`, 0 to 4, for every sample after the first `order`. */
function fixedResiduals(samples: Int32Array, order: number): Int32Array {
	let residuals = samples.slice();
	for (let pass = 0; pass < order; pass++) {
		const next = new Int32Array(residuals.length - 1);
		for (let i = 0; i < next.length; i++) next[i] = (residuals[i + 1] ?? 0) - (residuals[i] ?? 0);
		residuals = next;
	}
	return residuals;
}

const absoluteSum = (values: Int32Array) => values.reduce((sum, value) => sum + Math.abs(value), 0);

/** The fixed predictor order up to `maxOrder` that leaves the smallest residuals. */
function bestPredictor(samples: Int32Array, maxOrder: number): number {
	let best = 0;
	let bestSum = Number.POSITIVE_INFINITY;
	for (let order = 0; order <= Math.min(maxOrder, samples.length - 1); order++) {
		const sum = absoluteSum(fixedResiduals(samples, order));
		if (sum < bestSum) [best, bestSum] = [order, sum];
	}
	return best;
}

/** Writes the subframe header: a zero bit, the 6-bit type and no wasted bits. */
function header(writer: BitWriter, type: number): void {
	writer.write(0, 1);
	writer.write(type, 6);
	writer.write(0, 1);
}

function writeVerbatim(writer: BitWriter, samples: Int32Array, options: SubframeOptions): void {
	header(writer, 1);
	for (const sample of samples) writer.writeSigned(sample, options.bitsPerSample);
}

/** Writes one residual as a Rice code with `parameter`: the folded value's high bits in unary, then its low bits. */
function writeRice(writer: BitWriter, residual: number, parameter: number): void {
	const value = residual >= 0 ? 2 * residual : -2 * residual - 1;
	writer.unary(Math.floor(value / 2 ** parameter));
	if (parameter > 0) writer.write(value % 2 ** parameter, parameter);
}

/**
 * Writes the residuals Rice coded as `plan` says, with 5-bit parameters. Each partition covers an
 * equal share of the block; the first holds `warmUp` fewer residuals, as the warm-up samples come first.
 */
function writeResiduals(writer: BitWriter, residuals: Int32Array, plan: RicePlan, warmUp: number) {
	writer.write(1, 2);
	writer.write(plan.order, 4);
	const size = (residuals.length + warmUp) / plan.parameters.length;
	plan.parameters.forEach((parameter, part) => {
		writer.write(parameter, 5);
		const end = (part + 1) * size - warmUp;
		for (let at = Math.max(0, part * size - warmUp); at < end; at++) {
			writeRice(writer, residuals[at] ?? 0, parameter);
		}
	});
}

/** Writes one channel of a block as the smallest of a constant, a fixed predictor or verbatim subframe; a block of one sample, or of equal samples where a constant is not allowed, is written verbatim. */
export function flacSubframe(
	writer: BitWriter,
	samples: Int32Array,
	options: SubframeOptions,
): void {
	const first = samples[0] ?? 0;
	const constant = samples.every((sample) => sample === first);
	if (constant && options.constant) {
		header(writer, 0);
		writer.writeSigned(first, options.bitsPerSample);
		return;
	}
	if (constant) {
		writeVerbatim(writer, samples, options);
		return;
	}
	const order = bestPredictor(samples, options.maxPredictor);
	const residuals = fixedResiduals(samples, order);
	const plan = ricePlan(residuals, order, options.maxPartition);
	const fixedBits = order * options.bitsPerSample + 6 + plan.bits;
	if (fixedBits >= samples.length * options.bitsPerSample) {
		writeVerbatim(writer, samples, options);
		return;
	}
	header(writer, 8 + order);
	for (let i = 0; i < order; i++) writer.writeSigned(samples[i] ?? 0, options.bitsPerSample);
	writeResiduals(writer, residuals, plan, order);
}
