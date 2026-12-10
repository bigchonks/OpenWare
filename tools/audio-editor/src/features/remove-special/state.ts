import type { Command } from "../../model/command.ts";
import { pushState } from "../../model/history.ts";
import { project, setProject, type Track } from "../../model/project.ts";
import { transport } from "../../model/transport.ts";
import { clipsOutside } from "./logic/clips-outside.ts";
import { silenceSpan } from "./logic/silence-span.ts";

type Change = (track: Track, from: number, to: number) => Partial<Track>;

const selectedTracks = () => project.tracks.filter((track) => track.selected);
const canRemove = () =>
	transport.state !== "Playing" &&
	project.selection.end > project.selection.start &&
	selectedTracks().length > 0;

/** Changes each selected track over the selected time, as one undo step named after `command`. */
function changeSelected(command: string, change: Change): void {
	const { start, end } = project.selection;
	for (const track of selectedTracks())
		setProject("tracks", (each) => each.id === track.id, change(track, start, end));
	pushState(`${command}, ${(end - start).toFixed(2)} seconds at t=${start.toFixed(2)}`, command);
}

const leaveGap: Change = (track, from, to) => ({ clips: clipsOutside(track.clips, from, to) });
/** Trimming removes the clips' audio before the selection and after it. */
const trim: Change = ({ clips }, from, to) => ({
	clips: clipsOutside(clipsOutside(clips, -Infinity, from), to, Infinity),
});
const silence: Change = ({ channels, sampleRate }, from, to) => ({
	channels: silenceSpan(channels, Math.round(from * sampleRate), Math.round(to * sampleRate)),
});

/** A command that changes each selected track over the selected time, as one undo step named after it. */
function changing(id: string, name: string, keys: string, change: Change): Command {
	return { id, name, keys, enabled: canRemove, run: () => changeSelected(name, change) };
}

/** Edit > Remove Special, whose Trim Audio and Silence Audio are also Edit toolbar buttons; Cut and leave gap first runs `copy`. */
export function removeSpecialCommands(copy: () => void): Command[] {
	const cut = () => {
		copy();
		changeSelected("Cut and leave gap", leaveGap);
	};
	return [
		{ ...changing("edit.cut-leave-gap", "Cut and leave gap", "Ctrl+Alt+X", leaveGap), run: cut },
		changing("edit.delete-leave-gap", "Delete and leave gap", "Ctrl+Alt+K", leaveGap),
		{
			...changing("edit.silence", "Silence Audio", "Ctrl+L", silence),
			label: "Silence audio selection",
		},
		{
			...changing("edit.trim", "Trim Audio", "Ctrl+T", trim),
			label: "Trim audio outside selection",
		},
	];
}
