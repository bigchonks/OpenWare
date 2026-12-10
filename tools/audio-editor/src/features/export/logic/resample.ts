/** How many zero crossings of the sinc filter lie on each side of a sample. */
const ZERO_CROSSINGS = 16;

interface Filter {
	/** The filter's cutoff as a share of the source's Nyquist frequency. */
	cutoff: number;
	/** How many source samples the filter reaches on each side. */
	reach: number;
}

/** The Hann-windowed sinc filter's weight for a source sample `offset` samples away. */
function weight(offset: number, filter: Filter): number {
	const x = offset * filter.cutoff;
	const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
	const window = 0.5 + 0.5 * Math.cos((Math.PI * offset) / filter.reach);
	return filter.cutoff * sinc * window;
}

/** The signal's value at the fractional source position `at`. */
function valueAt(samples: Float32Array, at: number, filter: Filter): number {
	const first = Math.max(0, Math.ceil(at - filter.reach));
	const last = Math.min(samples.length - 1, Math.floor(at + filter.reach));
	let sum = 0;
	for (let n = first; n <= last; n++) sum += (samples[n] ?? 0) * weight(n - at, filter);
	return sum;
}

/** `samples` at `from` Hz as they sound at `to` Hz, band-limited so that lowering the rate does not alias. */
export function resample(samples: Float32Array, from: number, to: number): Float32Array {
	if (from === to) return samples.slice();
	const step = from / to;
	const cutoff = Math.min(1, to / from);
	const filter = { cutoff, reach: ZERO_CROSSINGS / cutoff };
	const out = new Float32Array(Math.round(samples.length / step));
	for (let i = 0; i < out.length; i++) out[i] = valueAt(samples, i * step, filter);
	return out;
}
