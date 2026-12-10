import { project, projectEnd, setProject, type Track } from "./project.ts";

/** Selects the time from `start` to `end`, neither before the project's start. */
export function selectTime(start: number, end: number): void {
	const from = Math.max(0, Math.min(start, end));
	setProject("selection", { start: from, end: Math.max(from, start, end) });
}

/** Selects exactly the tracks whose ids are given. */
export function selectTracks(ids: readonly number[]): void {
	setProject("tracks", {}, (track) => ({ selected: ids.includes(track.id) }));
}

/** Selects every track from the project's start to its end. */
export function selectAll(): void {
	selectTracks(project.tracks.map((track) => track.id));
	selectTime(0, projectEnd());
}

/** Selects no track, keeping the selected time. */
export function selectNone(): void {
	selectTracks([]);
}

/** The selected tracks, or every track while none is. */
export function selectedOrAllTracks(): Track[] {
	const selected = project.tracks.filter((track) => track.selected);
	return selected.length > 0 ? selected : project.tracks;
}

/** The starts and ends of the clips on the selected tracks, or on every track while none is, in time order. */
export function clipBoundaries(): number[] {
	const times = selectedOrAllTracks().flatMap((track) =>
		track.clips.flatMap((clip) => [clip.start, clip.end]),
	);
	return times.sort((a, b) => a - b);
}
