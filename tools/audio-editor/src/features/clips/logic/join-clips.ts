interface Clip {
	name: string;
	start: number;
	end: number;
}

interface ClipAudio {
	sampleRate: number;
	channels: Float32Array[];
	clips: Clip[];
}

/** Joins the clips that `from` to `to` touches into one named after the first, the gaps between them silent. */
export function joinClips(track: ClipAudio, from: number, to: number): ClipAudio {
	const touched = track.clips.filter((clip) => clip.end >= from && clip.start <= to);
	const [first] = touched;
	const last = touched.at(-1);
	if (first === undefined || last === undefined) return track;
	const sample = (time: number) => Math.round(time * track.sampleRate);
	const channels = track.channels.map((samples) => {
		const joined = samples.slice();
		for (const [i, clip] of touched.entries()) {
			joined.fill(0, sample(touched[i - 1]?.end ?? clip.start), sample(clip.start));
		}
		return joined;
	});
	const kept = track.clips.filter((clip) => !touched.includes(clip));
	const clips = [...kept, { ...first, end: last.end }].sort((a, b) => a.start - b.start);
	return { sampleRate: track.sampleRate, channels, clips };
}
