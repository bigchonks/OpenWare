import { celtMode } from "../../../shared/celt-mode.ts";

/** The taps of each of the three tap sets of the post-filter: the centre, ±1 and ±2. */
const TAPS = [
	[0.306640625, 0.2170410156, 0.1296386719],
	[0.4638671875, 0.2680664062, 0],
	[0.7998046875, 0.1000976562, 0],
];
/** The shortest pitch period the filter works with. */
const MIN_PERIOD = 15;

/** A setting of the post-filter: its pitch period, gain and tap set. */
export interface CombSetting {
	period: number;
	gain: number;
	tapset: number;
}

const valueAt = (values: ArrayLike<number>, i: number) => values[i] ?? 0;

/** The filter's response at `i` to the samples around one period back, with `gain` and `tapset`. */
function echo(x: Float64Array, i: number, setting: CombSetting): number {
	if (setting.gain === 0) return 0;
	const [g0 = 0, g1 = 0, g2 = 0] = (TAPS[setting.tapset] ?? []).map((tap) => tap * setting.gain);
	const t = i - Math.max(setting.period, MIN_PERIOD);
	return (
		g0 * valueAt(x, t) +
		g1 * (valueAt(x, t + 1) + valueAt(x, t - 1)) +
		g2 * (valueAt(x, t + 2) + valueAt(x, t - 2))
	);
}

/** Whether two settings filter alike, the periods counted from the shortest the filter works with. */
const alike = (a: CombSetting, b: CombSetting) =>
	a.gain === b.gain &&
	a.tapset === b.tapset &&
	Math.max(a.period, MIN_PERIOD) === Math.max(b.period, MIN_PERIOD);

/** The samples over which the old setting fades into the new: the window's overlap, none when they filter alike. */
function fadeLength(old: CombSetting, current: CombSetting, length: number): number {
	return alike(old, current) ? 0 : Math.min(celtMode().overlap, length);
}

/**
 * Runs the pitch post-filter in place over `length` samples of `x` from `at`, as libopus's
 * comb_filter does: a comb at the new setting, crossfaded over the window's overlap from the old
 * one. Samples before `at` must hold the filtered history, at least a period and two long.
 */
export function combFilter(
	x: Float64Array,
	[at = 0, length = 0]: number[],
	old: CombSetting,
	current: CombSetting,
): void {
	if (old.gain === 0 && current.gain === 0) return;
	const { window } = celtMode();
	const fade = fadeLength(old, current, length);
	const end = current.gain === 0 ? fade : length;
	for (let i = 0; i < end; i++) {
		const f = i < fade ? valueAt(window, i) ** 2 : 1;
		const faded = i < fade ? (1 - f) * echo(x, at + i, old) : 0;
		x[at + i] = valueAt(x, at + i) + faded + f * echo(x, at + i, current);
	}
}
