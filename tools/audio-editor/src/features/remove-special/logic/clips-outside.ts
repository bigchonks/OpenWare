type Span = { start: number; end: number };

/** The parts of the clips outside `from` to `to`, each staying at its time, so a clip across the span splits around a gap. */
export function clipsOutside<Clip extends Span>(clips: Clip[], from: number, to: number): Clip[] {
	return clips
		.flatMap((clip) => [
			{ ...clip, end: Math.min(clip.end, from) },
			{ ...clip, start: Math.max(clip.start, to) },
		])
		.filter((part) => part.end > part.start);
}
