/** The times at the left and right edges of the track area. */
export interface View {
	start: number;
	end: number;
}

/**
 * The view after zooming by `factor`, 2 showing half the time, about `time`, which keeps its place
 * across the track area. The view starts no earlier than 0 s.
 */
export function zoomAbout(view: View, time: number, factor: number): View {
	const span = (view.end - view.start) / factor;
	const start = Math.max(0, time - (time - view.start) / factor);
	return { start, end: start + span };
}
