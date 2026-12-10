/** The highest and lowest frequencies looked for, in Hz, and how many samples from the middle are compared. */
const [HIGHEST, LOWEST, SPAN] = [2000, 50, 4096];

/** The average product of `samples` with themselves `lag` samples later, for each lag up to `longest`. */
function correlations(samples: Float32Array, longest: number): number[] {
	return Array.from({ length: longest + 2 }, (_, lag) => {
		let sum = 0;
		for (let i = lag; i < samples.length; i++) sum += (samples[i] ?? 0) * (samples[i - lag] ?? 0);
		return lag < samples.length ? sum / (samples.length - lag) : 0;
	});
}

/** The lag of the first peak near the highest after the correlation first falls below 0, or 0 when there is none. */
function peakLag(scores: number[], shortest: number, longest: number): number {
	const at = (lag: number) => scores[lag] ?? 0;
	let lag = shortest;
	while (lag < longest && at(lag) > 0) lag++;
	const top = Math.max(...scores.slice(lag, longest + 1));
	if (!(top > 0)) return 0;
	while (at(lag) < 0.9 * top) lag++;
	while (at(lag + 1) > at(lag)) lag++;
	return lag;
}

/** The frequency in Hz of the strongest repeating period in the middle of `samples` at `rate`, found by autocorrelation, or 0 when there is none. */
export function foundFrequency(samples: Float32Array, rate: number): number {
	const middle = Math.max(0, Math.floor((samples.length - SPAN) / 2));
	const [shortest, longest] = [Math.floor(rate / HIGHEST), Math.ceil(rate / LOWEST)];
	const scores = correlations(samples.subarray(middle, middle + SPAN), longest);
	const lag = peakLag(scores, shortest, longest);
	if (lag === 0) return 0;
	const [before = 0, peak = 0, after = 0] = scores.slice(lag - 1, lag + 2);
	const offset = (before - after) / (2 * (before - 2 * peak + after)) || 0;
	return rate / (lag + offset);
}
