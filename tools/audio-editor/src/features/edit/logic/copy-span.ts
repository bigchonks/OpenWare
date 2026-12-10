import type { TrackAudio } from "./delete-span.ts";

/** The audio of a track from `from` to `to` as a piece starting at 0 s, with the parts of the clips inside it. */
export function copySpan(track: TrackAudio, from: number, to: number): TrackAudio {
	const first = Math.round(from * track.sampleRate);
	const last = Math.round(to * track.sampleRate);
	const channels = track.channels.map((samples) => {
		const piece = new Float32Array(last - first);
		piece.set(samples.subarray(first, last));
		return piece;
	});
	const clips = track.clips
		.filter((clip) => clip.end > from && clip.start < to)
		.map((clip) => ({
			name: clip.name,
			start: Math.max(clip.start, from) - from,
			end: Math.min(clip.end, to) - from,
		}));
	return { sampleRate: track.sampleRate, channels, clips };
}
