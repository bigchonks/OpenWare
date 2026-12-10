interface Span {
	start: number;
	end: number;
}

/** The clips with the one that `at` falls inside split there into two parts, both keeping its name. */
export function splitClips<Clip extends Span>(clips: readonly Clip[], at: number): Clip[] {
	return clips.flatMap((clip) =>
		clip.start < at && at < clip.end
			? [
					{ ...clip, end: at },
					{ ...clip, start: at },
				]
			: [clip],
	);
}
