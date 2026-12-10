interface Span {
	start: number;
	end: number;
}

interface TrackAudio<Clip extends Span> {
	sampleRate: number;
	channels: readonly Float32Array[];
	clips: readonly Clip[];
}

/** Track samples and clips moved `seconds` later (earlier if negative); samples before 0 s go. */
export function shiftTrack<Clip extends Span>(
	track: TrackAudio<Clip>,
	seconds: number,
): { channels: Float32Array[]; clips: Clip[] } {
	const offset = Math.round(seconds * track.sampleRate);
	const shift = offset / track.sampleRate;
	const channels = track.channels.map((samples) => {
		const moved = new Float32Array(Math.max(0, samples.length + offset));
		moved.set(samples.subarray(Math.max(0, -offset)), Math.max(0, offset));
		return moved;
	});
	const clips = track.clips.map((clip) => ({
		...clip,
		start: clip.start + shift,
		end: clip.end + shift,
	}));
	return { channels, clips };
}
