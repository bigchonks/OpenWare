import { splitClips } from "./split-clips.ts";

interface Span {
	start: number;
	end: number;
}

/** The clips split at `from` and `to`, as the parts inside that span and the parts outside it. */
export function partitionClips<Clip extends Span>(
	clips: readonly Clip[],
	from: number,
	to: number,
): [Clip[], Clip[]] {
	const parts = splitClips(splitClips(clips, from), to);
	const inside = (clip: Clip) => clip.start >= from && clip.end <= to;
	return [parts.filter(inside), parts.filter((clip) => !inside(clip))];
}
