import { createSignal } from "solid-js";
import { type Command, command } from "./command.ts";
import { isAudio, project, type Track } from "./project.ts";
import { selectTracks } from "./selection.ts";

const [syncLock, setSyncLock] = createSignal(false);

/** The groups sync-lock keeps in step: audio tracks with the label tracks right below. */
export function syncGroups(tracks: readonly Track[]): Track[][] {
	const groups: Track[][] = [];
	tracks.forEach((track, i) => {
		const previous = tracks[i - 1];
		const starts = previous === undefined || (isAudio(track) && !isAudio(previous));
		if (starts) groups.push([track]);
		else groups.at(-1)?.push(track);
	});
	return groups;
}

/** Tracks an edit of the selected tracks changes: those, plus their groups with sync-lock on. */
export function syncLockedTracks(): Track[] {
	if (!syncLock()) return project.tracks.filter((track) => track.selected);
	return syncGroups(project.tracks)
		.filter((group) => group.some((track) => track.selected))
		.flat();
}

export const selectSyncLockedCommand: Command = {
	...command("select.sync-locked", "In All Sync-Locked Tracks", "Ctrl+Shift+Y", () =>
		selectTracks(syncLockedTracks().map((track) => track.id)),
	),
	enabled: () => syncLock() && project.tracks.some((track) => track.selected),
};

export { setSyncLock, syncLock };
