/** The samples of the channels averaged into one channel. */
export const averaged = (channels: readonly Float32Array[]) =>
	(channels[0] ?? new Float32Array()).map(
		(_, i) => channels.reduce((sum, samples) => sum + (samples[i] ?? 0), 0) / channels.length,
	);
