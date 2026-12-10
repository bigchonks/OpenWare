import { valueBetween } from "./value-between.ts";

/**
 * The level in dB of each of `rows` pixel rows from the bottom up, from the power of each frequency
 * bin `binHz` apart. `edge` gives the frequency `share` of the way up. A row across several bins
 * takes the loudest, a narrower one reads between the nearest two, and High boost adds `boost` dB
 * per decade above 1 kHz.
 */
export function rowLevels(
	power: Float64Array,
	binHz: number,
	rows: number,
	[edge, boost]: [(share: number) => number, number],
): number[] {
	return Array.from({ length: rows }, (_, row) => {
		const [low, high] = [edge(row / rows) / binHz, edge((row + 1) / rows) / binHz];
		let value = valueBetween(power, (low + high) / 2);
		for (let bin = Math.ceil(low); bin < high; bin++) value = Math.max(value, power[bin] ?? 0);
		const hz = ((low + high) / 2) * binHz;
		return 10 * Math.log10(Math.max(value, 1e-12)) + (hz > 0 ? boost * Math.log10(hz / 1000) : 0);
	});
}
