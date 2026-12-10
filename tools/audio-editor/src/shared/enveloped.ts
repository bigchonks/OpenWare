/** Seconds from the clip's start, level as a share of full. */
export interface EnvelopePoint {
	time: number;
	value: number;
}

function levelAt(points: readonly EnvelopePoint[], time: number): number {
	const after = points.findIndex((point) => point.time > time);
	const [left, right] = [points[after - 1], points[after]];
	if (right === undefined) return points.at(-1)?.value ?? 1;
	if (left === undefined) return right.value;
	return left.value + ((right.value - left.value) * (time - left.time)) / (right.time - left.time);
}

/** `samples` scaled by `clip`'s envelope; the first is at `from` on the timeline, `rate` per second. */
export function enveloped(
	samples: Float32Array,
	clip: { start: number; envelope?: readonly EnvelopePoint[] | undefined },
	from: number,
	rate: number,
): Float32Array {
	const points = clip.envelope ?? [];
	if (points.length === 0) return samples;
	return samples.map((sample, i) => sample * levelAt(points, from - clip.start + i / rate));
}
