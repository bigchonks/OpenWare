/** What drawing needs of a track: its rate, its samples by timeline position, and the clips that place them. */
interface PlacedAudio {
	sampleRate: number;
	channels: Float32Array[];
	clips: { start: number; end: number }[];
}

/** The times at the left and right edges of the track area, and its width in pixels. */
interface View {
	start: number;
	end: number;
	width: number;
}

type Extent = [low: number, high: number];

/** The lowest and highest of `samples`; 0 and 0 for none. */
function extent(samples: Float32Array): Extent {
	let low = samples[0] ?? 0;
	let high = low;
	for (const value of samples) {
		low = Math.min(low, value);
		high = Math.max(high, value);
	}
	return [low, high];
}

/** The lowest and highest sample the clips hold between `from` and `to`, or null where no clip is. */
function column(
	track: PlacedAudio,
	samples: Float32Array,
	from: number,
	to: number,
): Extent | null {
	const parts = track.clips.flatMap((clip) => {
		const [start, end] = [Math.max(from, clip.start), Math.min(to, clip.end)];
		if (end <= start) return [];
		const first = Math.floor(start * track.sampleRate);
		const last = Math.max(first + 1, Math.ceil(end * track.sampleRate));
		return [extent(samples.subarray(first, last))];
	});
	if (parts.length === 0) return null;
	return [Math.min(...parts.map(([low]) => low)), Math.max(...parts.map(([, high]) => high))];
}

/** For each channel, the lowest and highest sample in each pixel column across the view, or null where no clip is. */
export function trackWaveform(track: PlacedAudio, view: View): (Extent | null)[][] {
	const columns = Math.max(1, Math.round(view.width));
	const step = (view.end - view.start) / columns;
	return track.channels.map((samples) =>
		Array.from({ length: columns }, (_, x) => {
			const from = view.start + x * step;
			return column(track, samples, from, from + step);
		}),
	);
}
