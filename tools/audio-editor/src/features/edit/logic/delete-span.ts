interface Clip {
	name: string;
	start: number;
	end: number;
}

/** A track's audio: its samples by timeline position, one array per channel, and the clips that place them. */
export interface TrackAudio {
	sampleRate: number;
	channels: Float32Array[];
	clips: Clip[];
}

/** A copy of the samples with those from index `last` up to `end` moved back to index `first`. */
function closedUp(samples: Float32Array, first: number, last: number, end: number): Float32Array {
	return samples.slice().copyWithin(first, last, end);
}

/** A clip moved left by `seconds`. */
const movedBack = (clip: Clip, seconds: number): Clip => ({
	...clip,
	start: clip.start - seconds,
	end: clip.end - seconds,
});
/** A clip's parts outside `from` to `to`; later parts move left by the removed time, with `moveLater` later clips too. */
function clipParts(clip: Clip, [from, to]: [number, number], moveLater: boolean): Clip[] {
	if (clip.end <= from) return [clip];
	if (clip.start >= to) return [moveLater ? movedBack(clip, to - from) : clip];
	const parts: Clip[] = [];
	if (clip.start < from) parts.push({ ...clip, end: Math.min(clip.end, from) });
	if (clip.end > to) {
		parts.push({
			...clip,
			start: Math.max(clip.start, to) - (to - from),
			end: clip.end - (to - from),
		});
	}
	return parts;
}

/** Where the first audio at or after `to` starts: `to` inside a clip, else the next clip's start, else `to`. */
function nextAudio(track: TrackAudio, to: number): number {
	const starts = track.clips.flatMap((clip) => (clip.end > to ? [Math.max(clip.start, to)] : []));
	return starts.length > 0 ? Math.min(...starts) : to;
}
/**
 * Removes `from` to `to` from a track: a clip across `to` closes up with a boundary at the cut, and
 * later clips stay. With `moveLater`, as while editing a clip can move other clips, the empty time up to
 * the next audio goes too, and every later clip moves left.
 */
export function deleteSpan(
	track: TrackAudio,
	from: number,
	to: number,
	moveLater = false,
): TrackAudio {
	if (to <= from) return track;
	const until = moveLater ? nextAudio(track, to) : to;
	const across = track.clips.find((clip) => clip.start < until && clip.end > until);
	const sample = (time: number) => Math.round(time * track.sampleRate);
	const end = moveLater ? Number.POSITIVE_INFINITY : sample(across?.end ?? until);
	return {
		sampleRate: track.sampleRate,
		channels: track.channels.map((samples) => closedUp(samples, sample(from), sample(until), end)),
		clips: track.clips.flatMap((clip) => clipParts(clip, [from, until], moveLater)),
	};
}
