/** How many steps each half of the range has in each PCM format. */
const STEPS: Record<string, number> = { pcm16: 2 ** 15, pcm24: 2 ** 23 };
/** `samples` as a track in `format` stores them: rounded to the steps of a PCM format, or as they are in 32-bit float. */
export function quantized(samples: Float32Array, format: string): Float32Array {
	const steps = STEPS[format];
	if (steps === undefined) return samples;
	return samples.map((x) => Math.max(-steps, Math.min(steps - 1, Math.round(x * steps))) / steps);
}
