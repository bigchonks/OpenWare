/** The lowest and highest sample under each of `columns` equal columns. */
export function columnPeaks(samples: Float32Array, columns: number): [number, number][] {
	const peaks: [number, number][] = [];
	for (let x = 0; x < columns; x++) {
		const from = Math.floor((x * samples.length) / columns);
		const to = Math.max(from + 1, Math.floor(((x + 1) * samples.length) / columns));
		let low = 0;
		let high = 0;
		for (let i = from; i < Math.min(to, samples.length); i++) {
			const value = samples[i] ?? 0;
			low = Math.min(low, value);
			high = Math.max(high, value);
		}
		peaks.push([low, high]);
	}
	return peaks;
}
