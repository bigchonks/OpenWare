/** Whether every channel is digital silence at sample `index`. */
const silentAt = (channels: readonly Float32Array[], index: number) =>
	channels.every((samples) => samples[index] === 0);

/** The runs of digital silence from sample `first` up to `last`, each at least `shortest` samples long, as [start, end). */
export function silentRuns(
	channels: readonly Float32Array[],
	first: number,
	last: number,
	shortest: number,
): [number, number][] {
	const runs: [number, number][] = [];
	let runStart = first;
	for (let i = first; i <= last; i++) {
		if (i < last && silentAt(channels, i)) continue;
		if (i - runStart >= shortest) runs.push([runStart, i]);
		runStart = i + 1;
	}
	return runs;
}
