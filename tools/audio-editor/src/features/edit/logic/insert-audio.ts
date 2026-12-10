import type { TrackAudio } from "./delete-span.ts";

type Clip = TrackAudio["clips"][number];

/** The samples with `piece` put in at index `offset`, after silence when they end before it. */
function withPiece(samples: Float32Array, offset: number, piece: Float32Array): Float32Array {
	const out = new Float32Array(Math.max(samples.length, offset) + piece.length);
	out.set(samples.subarray(0, offset));
	out.set(piece, offset);
	out.set(samples.subarray(offset), offset + piece.length);
	return out;
}

/** A clip after inserting `added` seconds at `at`: the host clip grows, and clips from `at` on move right. */
function shifted(clip: Clip, host: Clip | undefined, at: number, added: number): Clip {
	if (clip === host) return { ...clip, end: clip.end + added };
	if (clip.start < at) return clip;
	return { ...clip, start: clip.start + added, end: clip.end + added };
}

/** A clip after inserting `added` seconds at `at` as a clip of its own: a clip across `at` splits, later ones move right. */
function opened(clip: Clip, at: number, added: number): Clip[] {
	if (clip.start >= at || clip.end <= at) return [shifted(clip, undefined, at, added)];
	return [
		{ ...clip, end: at },
		{ ...clip, start: at + added, end: clip.end + added },
	];
}

/**
 * Inserts `piece` into a track at `at`, converted to the track's rate and channels; later audio moves
 * right. Inside or at the edge of a clip the piece joins that clip, in empty space it brings its own clips;
 * `asNewClips` keeps its own clips anywhere, splitting the clip it lands in.
 */
export function insertAudio(
	track: TrackAudio,
	at: number,
	piece: TrackAudio,
	asNewClips = false,
): TrackAudio {
	const ratio = piece.sampleRate / track.sampleRate;
	const frames = Math.round((piece.channels[0]?.length ?? 0) / ratio);
	const offset = Math.round(at * track.sampleRate);
	const channels = track.channels.map((samples, channel) => {
		const source = piece.channels[Math.min(channel, piece.channels.length - 1)];
		const part = Float32Array.from(
			{ length: frames },
			(_, i) => source?.[Math.floor(i * ratio)] ?? 0,
		);
		return withPiece(samples, offset, part);
	});
	const added = frames / track.sampleRate;
	const host = asNewClips
		? undefined
		: track.clips.find((clip) => clip.start <= at && at <= clip.end);
	const own = host === undefined ? piece.clips : [];
	const clips = [
		...track.clips.flatMap((clip) =>
			asNewClips ? opened(clip, at, added) : [shifted(clip, host, at, added)],
		),
		...own.map((clip) => ({ ...clip, start: clip.start + at, end: clip.end + at })),
	];
	return { sampleRate: track.sampleRate, channels, clips: clips.sort((a, b) => a.start - b.start) };
}
