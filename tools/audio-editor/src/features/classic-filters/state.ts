import type { Args } from "../../model/command.ts";
import { choiceField, effectCommand, filtered } from "../../model/effect.ts";

type Complex = [number, number];
const quotient = ([a, b]: Complex, [c, d]: Complex): Complex => {
	const size = c * c + d * d;
	return [(a * c + b * d) / size, (b * c - a * d) / size];
};
/** Where the bilinear transform takes the analog point `s`, in units of the cutoff prewarped to `k`. */
const bilinear = ([re, im]: Complex, k: number) =>
	quotient([1 + re * k, im * k], [1 - re * k, -im * k]);
/** A filter section's coefficients b0, b1, b2, a1 and a2 for a digital pole and zero, with their conjugates when `pair`, scaled to unit gain at 0 Hz for a lowpass or at half the rate for a highpass. */
function section([pr, pi]: Complex, [zr, zi]: Complex, high: boolean, pair: boolean) {
	const b = pair ? [1, -2 * zr, zr * zr + zi * zi] : [1, -zr, 0];
	const a = pair ? [1, -2 * pr, pr * pr + pi * pi] : [1, -pr, 0];
	const sign = high ? -1 : 1;
	const at = (c: number[]) => (c[0] ?? 0) + sign * (c[1] ?? 0) + (c[2] ?? 0);
	return [...b.map((c) => (c * at(a)) / at(b)), a[1] ?? 0, a[2] ?? 0];
}
/** The analog prototype's pole and zero of section `index` of `order`, for a cutoff of 1: the zero null when it lies at infinity. */
function prototype(settings: Args, order: number, index: number): [Complex, Complex | null] {
	const angle = (Math.PI * (2 * index + 1)) / (2 * order);
	const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
	if (settings.filterType === "butterworth") return [[-sin, cos], null];
	const second = settings.filterType === "chebyshev-type-ii";
	const db = Number(second ? settings.minimumStopbandAttenuation : settings.passbandRipple);
	const epsilon = Math.sqrt(10 ** (db / 10) - 1);
	const mu = Math.asinh(second ? epsilon : 1 / epsilon) / order;
	const pole: Complex = [-Math.sinh(mu) * sin, Math.cosh(mu) * cos];
	if (!second) return [pole, null];
	return [quotient([1, 0], pole), Math.abs(cos) < 1e-9 ? null : [0, 1 / cos]];
}
/** The sections of the filter the settings describe: one per pair of poles, and a first-order one for an odd order. */
function sections(settings: Args, rate: number): number[][] {
	const order = Math.round(Number(settings.order));
	const high = settings.subtype === "highpass";
	const k = Math.tan((Math.PI * Math.min(Number(settings.cutoff), rate * 0.499)) / rate);
	const place = (s: Complex) => bilinear(high ? quotient([1, 0], s) : s, k);
	return Array.from({ length: Math.ceil(order / 2) }, (_, index) => {
		const [pole, zero] = prototype(settings, order, index);
		const digitalZero: Complex = zero === null ? [high ? 1 : -1, 0] : place(zero);
		return section(place(pole), digitalZero, high, 2 * index + 1 < order);
	});
}
const ORDERS = Array.from({ length: 10 }, (_, i): [string, string] => [`${i + 1}`, `${i + 1}`]);
/** Classic Filters, a Butterworth or Chebyshev lowpass or highpass filter of the chosen order. */
export const classicFiltersCommand = effectCommand({
	id: "effect.classic-filters",
	name: "Classic Filters",
	fields: [
		choiceField("filterType", "Filter Type", [
			"Butterworth",
			"Chebyshev Type I",
			"Chebyshev Type II",
		]),
		{ arg: "order", label: "Order", options: ORDERS },
		{ arg: "passbandRipple", label: "Passband Ripple (dB)", min: 0, step: 0.1 },
		choiceField("subtype", "Subtype", ["Lowpass", "Highpass"]),
		{ arg: "cutoff", label: "Cutoff (Hz)", min: 1, step: 0.1 },
		{ arg: "minimumStopbandAttenuation", label: "Minimum Stopband Attenuation (dB)", min: 0 },
	],
	defaults: {
		...{ filterType: "butterworth", order: "1", passbandRipple: 1, subtype: "lowpass" },
		...{ cutoff: 1000, minimumStopbandAttenuation: 30 },
	},
	process: (channels, settings, rate) =>
		channels.map((samples) => sections(settings, rate).reduce(filtered, samples)),
});
