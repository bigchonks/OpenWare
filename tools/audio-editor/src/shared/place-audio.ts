/** Where new audio goes on a track: the samples to clear first, one part per channel, and the sample it starts at. */
export interface Placement {
	clear: [number, number];
	parts: readonly Float32Array[];
	at: number;
}

/** `channels` with the samples `placement` clears silenced and its parts written in from its start, made longer when they need room. */
export function placeAudio(
	channels: readonly Float32Array[],
	placement: Placement,
): Float32Array[] {
	const [from, to] = placement.clear;
	return channels.map((samples, channel) => {
		const part = placement.parts[channel] ?? new Float32Array();
		const placed = new Float32Array(Math.max(samples.length, placement.at + part.length));
		placed.set(samples);
		placed.fill(0, from, Math.min(to, samples.length));
		placed.set(part, placement.at);
		return placed;
	});
}
