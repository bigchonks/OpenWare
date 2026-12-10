/** How many bins on each side a peak must be louder than, and how far below the loudest bin it may lie. */
const REACH = 4;
const DEPTH = 1e-4;

/** The bin `k` of `power` moved to the top of the parabola through it and its neighbours' levels. */
function refined(power: Float64Array, k: number): number {
	const [before, at, after] = [k - 1, k, k + 1].map((bin) => Math.log((power[bin] ?? 0) || 1e-30));
	const bend = (before ?? 0) - 2 * (at ?? 0) + (after ?? 0);
	return bend < 0 ? k + (0.5 * ((before ?? 0) - (after ?? 0))) / bend : k;
}

/** The frequency of the first peak of `power`, a spectrum of `binHz` per bin, above `hz`, or below it unless `up`: a bin louder than the bins around it and within 40 dB of the loudest. */
export function nextPeak(
	power: Float64Array,
	binHz: number,
	hz: number,
	up: boolean,
): number | undefined {
	const floor = Math.max(...power) * DEPTH;
	const step = up ? 1 : -1;
	for (let k = Math.round(hz / binHz) + step; k > 0 && k < power.length - 1; k += step) {
		const level = power[k] ?? 0;
		if (
			level > floor &&
			level === Math.max(...power.subarray(Math.max(0, k - REACH), k + REACH + 1))
		)
			return refined(power, k) * binHz;
	}
	return undefined;
}
