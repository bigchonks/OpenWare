/** Channels made as long as the longest of them by silence at their ends, a missing one silent throughout. */
export function paddedToLongest(channels: (Float32Array | undefined)[]): Float32Array[] {
	const length = Math.max(...channels.map((samples) => samples?.length ?? 0));
	return channels.map((samples) => {
		const out = new Float32Array(length);
		out.set(samples ?? []);
		return out;
	});
}
