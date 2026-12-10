import type { Track } from "./project.ts";

/** Sum of squares of clip samples from `start` to `end`; gaps are silent. */
export function sumOfSquares(track: Track, channel: number, [start, end]: number[]): number {
	return track.clips.reduce((sum, clip) => {
		const edges = [Math.max(start ?? 0, clip.start), Math.min(end ?? 0, clip.end)];
		const [first = 0, last = 0] = edges.map((time) => Math.round(time * track.sampleRate));
		const samples = track.channels[channel]?.subarray(first, Math.max(first, last));
		return (samples ?? new Float32Array()).reduce((total, sample) => total + sample * sample, sum);
	}, 0);
}
